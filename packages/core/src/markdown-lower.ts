import type { Program } from 'estree';
import type { PhrasingContent, Root, RootContent } from 'mdast';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import remarkStringify from 'remark-stringify';
import { unified } from 'unified';
import { BUILTIN_MARKDOWN_RENDERERS } from './builtin-lowerers.ts';
import { evaluateMdxEstree } from './markdown-lower-expr.ts';
import type { CheckDiagnostic, MarkdownComponentRenderer } from './types.ts';

export interface LowerMdxContext {
  readonly data: Readonly<Record<string, unknown>>;
  readonly locale: string;
  readonly slug: string;
  readonly frontmatter: Readonly<Record<string, unknown>>;
  readonly markdownRenderers?: Readonly<Record<string, MarkdownComponentRenderer>>;
  readonly filePath?: string;
}

export interface LowerMdxResult {
  readonly markdown: string;
  readonly diagnostics: readonly CheckDiagnostic[];
}

const ALLOWED_HTML_TAGS = new Set([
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

const VOID_HTML_TAGS = new Set(['br', 'col', 'hr', 'img', 'source', 'wbr']);
const PASCAL_CASE_PATTERN = /^[A-Z]/;

const markdownProcessor = unified()
  .use(remarkParse)
  .use(remarkMdx)
  .use(remarkFrontmatter, ['yaml'])
  .use(remarkGfm)
  .use(remarkStringify, {
    bullet: '-',
    fences: true,
    emphasis: '*',
    strong: '*',
    resourceLink: true,
  });

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isProgram(value: unknown): value is Program {
  return isObjectRecord(value) && value['type'] === 'Program' && Array.isArray(value['body']);
}

function pushDiagnostic(
  diagnostics: CheckDiagnostic[],
  node: object,
  filePath: string | undefined,
  message: string,
): void {
  const pos: unknown = Reflect.get(node, 'position');
  const start = isObjectRecord(pos) && isObjectRecord(pos['start']) ? pos['start'] : undefined;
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

function escapeHtmlAttr(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
}

function extractNodeEstree(node: object): Program | undefined {
  const data: unknown = Reflect.get(node, 'data');
  if (!isObjectRecord(data)) {
    return undefined;
  }
  const estree: unknown = data['estree'];
  return isProgram(estree) ? estree : undefined;
}

function parseJsxAttributes(
  node: object,
  ctx: LowerMdxContext,
  diagnostics: CheckDiagnostic[],
): Record<string, unknown> {
  const rawAttrs: unknown = Reflect.get(node, 'attributes');
  const props: Record<string, unknown> = {};
  if (!Array.isArray(rawAttrs)) {
    return props;
  }

  for (const attr of rawAttrs) {
    if (!isObjectRecord(attr)) {
      continue;
    }
    if (attr['type'] === 'mdxJsxExpressionAttribute') {
      pushDiagnostic(
        diagnostics,
        attr,
        ctx.filePath,
        'Spread JSX attributes cannot be statically lowered to Markdown.',
      );
      continue;
    }
    if (attr['type'] !== 'mdxJsxAttribute' || typeof attr['name'] !== 'string') {
      continue;
    }
    const name = attr['name'];
    const value = attr['value'];
    if (value === null || value === undefined) {
      props[name] = true;
      continue;
    }
    if (typeof value === 'string') {
      props[name] = value;
      continue;
    }
    if (isObjectRecord(value) && value['type'] === 'mdxJsxAttributeValueExpression') {
      const evaluated = evaluateMdxEstree(extractNodeEstree(value), {
        data: ctx.data,
        frontmatter: ctx.frontmatter,
      });
      if (evaluated.isComment) {
        continue;
      }
      if (!evaluated.ok) {
        pushDiagnostic(
          diagnostics,
          value,
          ctx.filePath,
          `Prop "${name}" expression failed static lowering: ${evaluated.reason}`,
        );
        continue;
      }
      props[name] = evaluated.value;
    }
  }

  return props;
}

function formatPrimitiveOrJson(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value) ?? '';
}

function formatHtmlAttributes(props: Readonly<Record<string, unknown>>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(props)) {
    if (value === false || value === undefined || value === null) {
      continue;
    }
    if (value === true) {
      parts.push(key);
      continue;
    }
    parts.push(`${key}="${escapeHtmlAttr(formatPrimitiveOrJson(value))}"`);
  }
  return parts.length > 0 ? ` ${parts.join(' ')}` : '';
}

function lowerChildrenToMarkdown(
  children: readonly RootContent[],
  renderers: Readonly<Record<string, MarkdownComponentRenderer>>,
  ctx: LowerMdxContext,
  diagnostics: CheckDiagnostic[],
): string {
  const lowered = lowerNodeList(children, renderers, ctx, diagnostics);
  if (lowered.length === 0) {
    return '';
  }
  const subRoot: Root = { type: 'root', children: lowered };
  return markdownProcessor.stringify(subRoot).trim();
}

function serializeHtmlInlineChildren(
  children: readonly RootContent[],
  renderers: Readonly<Record<string, MarkdownComponentRenderer>>,
  ctx: LowerMdxContext,
  diagnostics: CheckDiagnostic[],
): string {
  let output = '';
  for (const child of children) {
    if (child.type === 'text') {
      output += child.value;
      continue;
    }
    if (child.type === 'mdxJsxFlowElement' || child.type === 'mdxJsxTextElement') {
      const lowered = lowerJsxElement(child, renderers, ctx, diagnostics, true);
      for (const node of lowered) {
        output += node.type === 'html' || node.type === 'text' ? node.value : stringifySingle(node);
      }
      continue;
    }
    if (child.type === 'paragraph') {
      output += serializeHtmlInlineChildren(child.children, renderers, ctx, diagnostics);
      continue;
    }
    const lowered = lowerNode(child, renderers, ctx, diagnostics);
    for (const node of lowered) {
      output += node.type === 'html' || node.type === 'text' ? node.value : stringifySingle(node);
    }
  }
  return output;
}

function stringifySingle(node: RootContent): string {
  const subRoot: Root = { type: 'root', children: [node] };
  return markdownProcessor.stringify(subRoot).trim();
}

function lowerJsxElement(
  node: RootContent,
  renderers: Readonly<Record<string, MarkdownComponentRenderer>>,
  ctx: LowerMdxContext,
  diagnostics: CheckDiagnostic[],
  compactHtml = false,
): RootContent[] {
  const rawName: unknown = Reflect.get(node, 'name');
  const rawChildren: unknown = Reflect.get(node, 'children');
  const children = Array.isArray(rawChildren) ? (rawChildren as RootContent[]) : [];

  if (rawName === null || rawName === undefined) {
    return lowerNodeList(children, renderers, ctx, diagnostics);
  }

  const name = typeof rawName === 'string' ? rawName : '';
  const hasRenderer = Object.hasOwn(renderers, name);
  if (hasRenderer) {
    const renderer = renderers[name];
    if (renderer === undefined) {
      return [];
    }
    const props = parseJsxAttributes(node, ctx, diagnostics);
    const childrenMarkdown = lowerChildrenToMarkdown(children, renderers, ctx, diagnostics);
    const rendered = renderer(props, childrenMarkdown, {
      data: ctx.data,
      locale: ctx.locale,
      slug: ctx.slug,
      frontmatter: ctx.frontmatter,
    });
    return rendered.length > 0 ? [{ type: 'html', value: rendered }] : [];
  }

  if (PASCAL_CASE_PATTERN.test(name)) {
    pushDiagnostic(
      diagnostics,
      node,
      ctx.filePath,
      `Unregistered JSX component "<${name}>" cannot be statically lowered to Markdown.`,
    );
    return [];
  }

  if (!ALLOWED_HTML_TAGS.has(name)) {
    pushDiagnostic(
      diagnostics,
      node,
      ctx.filePath,
      `Disallowed HTML/JSX tag "<${name}>" cannot be emitted in Markdown mirrors.`,
    );
    return [];
  }

  const props = parseJsxAttributes(node, ctx, diagnostics);
  const attrs = formatHtmlAttributes(props);
  if (VOID_HTML_TAGS.has(name)) {
    return [{ type: 'html', value: `<${name}${attrs} />` }];
  }
  const inner =
    compactHtml ||
    name === 'details' ||
    name === 'summary' ||
    name === 'kbd' ||
    name === 'table' ||
    name === 'thead' ||
    name === 'tbody' ||
    name === 'tfoot' ||
    name === 'tr' ||
    name === 'th' ||
    name === 'td'
      ? serializeHtmlInlineChildren(children, renderers, ctx, diagnostics)
      : lowerChildrenToMarkdown(children, renderers, ctx, diagnostics);
  return [{ type: 'html', value: `<${name}${attrs}>${inner}</${name}>` }];
}

function lowerExpressionNode(
  node: RootContent,
  ctx: LowerMdxContext,
  diagnostics: CheckDiagnostic[],
): RootContent[] {
  const evaluated = evaluateMdxEstree(extractNodeEstree(node), {
    data: ctx.data,
    frontmatter: ctx.frontmatter,
  });
  if (evaluated.isComment) {
    return [];
  }
  if (!evaluated.ok) {
    pushDiagnostic(diagnostics, node, ctx.filePath, evaluated.reason);
    return [];
  }
  if (evaluated.value === undefined || evaluated.value === null) {
    return [];
  }
  if (
    typeof evaluated.value !== 'string' &&
    typeof evaluated.value !== 'number' &&
    typeof evaluated.value !== 'boolean'
  ) {
    pushDiagnostic(
      diagnostics,
      node,
      ctx.filePath,
      'Expression resolved to a non-primitive value and cannot be emitted inline in Markdown.',
    );
    return [];
  }
  return [{ type: 'text', value: String(evaluated.value) }];
}

function lowerNode(
  node: RootContent,
  renderers: Readonly<Record<string, MarkdownComponentRenderer>>,
  ctx: LowerMdxContext,
  diagnostics: CheckDiagnostic[],
): RootContent[] {
  if (node.type === 'yaml' || node.type === 'mdxjsEsm') {
    return [];
  }
  if (node.type === 'code' || node.type === 'inlineCode') {
    return [node];
  }
  if (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') {
    return lowerJsxElement(node, renderers, ctx, diagnostics);
  }
  if (node.type === 'mdxFlowExpression' || node.type === 'mdxTextExpression') {
    return lowerExpressionNode(node, ctx, diagnostics);
  }

  if ('children' in node && Array.isArray(node.children)) {
    const nextChildren = lowerNodeList(node.children, renderers, ctx, diagnostics);
    return [{ ...node, children: nextChildren as PhrasingContent[] } as RootContent];
  }

  return [node];
}

function lowerNodeList(
  nodes: readonly RootContent[],
  renderers: Readonly<Record<string, MarkdownComponentRenderer>>,
  ctx: LowerMdxContext,
  diagnostics: CheckDiagnostic[],
): RootContent[] {
  const out: RootContent[] = [];
  for (const node of nodes) {
    out.push(...lowerNode(node, renderers, ctx, diagnostics));
  }
  return out;
}

/**
 * Statically lowers MDX source into clean GFM Markdown via `remark-parse`, `remark-mdx`,
 * and `remark-gfm` with zero dynamic JavaScript evaluation.
 */
export function lowerMdxToMarkdown(source: string, ctx: LowerMdxContext): LowerMdxResult {
  const diagnostics: CheckDiagnostic[] = [];
  const renderers: Record<string, MarkdownComponentRenderer> = {
    ...BUILTIN_MARKDOWN_RENDERERS,
    ...ctx.markdownRenderers,
  };

  const parsedTree = markdownProcessor.parse(source);
  const loweredChildren = lowerNodeList(parsedTree.children, renderers, ctx, diagnostics);
  const loweredRoot: Root = {
    type: 'root',
    children: loweredChildren,
  };
  const markdown = markdownProcessor.stringify(loweredRoot).trimEnd() + '\n';
  return { markdown, diagnostics };
}
