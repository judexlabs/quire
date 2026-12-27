import type { CheckDiagnostic } from './types.ts';

export const ALLOWED_HTML_TAGS = new Set([
  'a',
  'abbr',
  'b',
  'blockquote',
  'br',
  'caption',
  'code',
  'col',
  'colgroup',
  'dd',
  'del',
  'details',
  'div',
  'dl',
  'dt',
  'em',
  'figcaption',
  'figure',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'img',
  'ins',
  'kbd',
  'li',
  'mark',
  'ol',
  'p',
  'picture',
  'pre',
  'q',
  's',
  'samp',
  'small',
  'source',
  'span',
  'strong',
  'sub',
  'summary',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
  'var',
  'wbr',
]);

export const VOID_HTML_TAGS = new Set(['br', 'col', 'hr', 'img', 'source', 'wbr']);

const URL_ATTRS = new Set(['href', 'src', 'formaction', 'action']);
const NAV_FORM_URL_ATTRS = new Set(['href', 'formaction', 'action']);
const EVENT_HANDLER_PATTERN = /^on[a-z]/i;
const UNSAFE_URL_SCHEME_PATTERN = /^(?:javascript|vbscript):/i;
const UNSAFE_NAV_URL_SCHEME_PATTERN = /^(?:javascript|vbscript|data):/i;

function escapeHtmlAttr(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
}

function formatPrimitiveOrJson(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value) ?? '';
}

function normalizeUrlForSchemeCheck(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code > 0x20 && code !== 0x7f) {
      out += raw[i] ?? '';
    }
  }
  return out.toLowerCase();
}

/**
 * Returns `true` when `raw` uses a disallowed URL scheme (`javascript:`, `vbscript:`,
 * and `data:` when `rejectData` is true) after stripping ASCII control/whitespace characters.
 */
export function isUnsafeUrlScheme(raw: string, rejectData = false): boolean {
  const normalized = normalizeUrlForSchemeCheck(raw);
  return rejectData
    ? UNSAFE_NAV_URL_SCHEME_PATTERN.test(normalized)
    : UNSAFE_URL_SCHEME_PATTERN.test(normalized);
}

/**
 * Validates and formats HTML attributes for allowlisted lowercase tags, rejecting inline
 * `on*` event handlers and unsafe `javascript:` / `vbscript:` (plus `data:` on navigation/form attrs)
 * URL schemes with `QUIRE-MDX-001`.
 */
export function formatSanitizedHtmlAttributes(
  tagName: string,
  props: Readonly<Record<string, unknown>>,
  onViolation: (message: string) => void,
): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(props)) {
    const lowerKey = key.toLowerCase();
    if (EVENT_HANDLER_PATTERN.test(lowerKey)) {
      onViolation(
        `Event handler attribute "${key}" on "<${tagName}>" is disallowed in Markdown mirrors.`,
      );
      continue;
    }
    if (value === false || value === undefined || value === null) {
      continue;
    }
    if (value === true) {
      parts.push(key);
      continue;
    }
    const serialized = formatPrimitiveOrJson(value);
    if (
      URL_ATTRS.has(lowerKey) &&
      typeof value === 'string' &&
      isUnsafeUrlScheme(value, NAV_FORM_URL_ATTRS.has(lowerKey))
    ) {
      onViolation(
        `Unsafe URL scheme in "${key}" on "<${tagName}>" is disallowed in Markdown mirrors.`,
      );
      continue;
    }
    parts.push(`${key}="${escapeHtmlAttr(serialized)}"`);
  }
  return parts.length > 0 ? ` ${parts.join(' ')}` : '';
}

export function pushMdxDiagnostic(
  diagnostics: CheckDiagnostic[],
  node: object,
  filePath: string | undefined,
  message: string,
): void {
  const pos: unknown = Reflect.get(node, 'position');
  const start =
    typeof pos === 'object' && pos !== null && 'start' in pos && typeof pos.start === 'object'
      ? (pos.start as Record<string, unknown> | null)
      : null;
  const line = typeof start?.['line'] === 'number' ? start['line'] : undefined;
  const column = typeof start?.['column'] === 'number' ? start['column'] : undefined;
  diagnostics.push({
    code: 'QUIRE-MDX-001',
    severity: 'error',
    message,
    ...(filePath !== undefined ? { file: filePath } : {}),
    ...(line !== undefined ? { line } : {}),
    ...(column !== undefined ? { column } : {}),
  });
}
