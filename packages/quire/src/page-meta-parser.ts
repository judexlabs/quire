import type { HeadTag, LocalizedText, PageMeta } from '@judexlabs/quire-core';

const EXPORT_PAGE_META_PATTERN = /export\s+const\s+pageMeta\b(?:\s*:\s*[^=]+)?\s*=/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

class LiteralParser {
  private readonly source: string;
  private index: number;

  constructor(source: string, startIndex: number) {
    this.source = source;
    this.index = startIndex;
  }

  private peek(): string {
    return this.source[this.index] ?? '';
  }

  private skipTrivia(): void {
    while (this.index < this.source.length) {
      const ch = this.peek();
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        this.index += 1;
        continue;
      }
      if (ch === '/' && this.source[this.index + 1] === '/') {
        this.index += 2;
        while (this.index < this.source.length && this.peek() !== '\n') {
          this.index += 1;
        }
        continue;
      }
      if (ch === '/' && this.source[this.index + 1] === '*') {
        this.index += 2;
        while (
          this.index < this.source.length &&
          !(this.peek() === '*' && this.source[this.index + 1] === '/')
        ) {
          this.index += 1;
        }
        this.index += 2;
        continue;
      }
      break;
    }
  }

  private parseString(quote: string): string | undefined {
    this.index += 1;
    let out = '';
    while (this.index < this.source.length) {
      const ch = this.peek();
      if (ch === '\\') {
        this.index += 1;
        const escaped = this.peek();
        if (escaped === 'n') out += '\n';
        else if (escaped === 'r') out += '\r';
        else if (escaped === 't') out += '\t';
        else if (escaped === 'u') {
          const hex = this.source.slice(this.index + 1, this.index + 5);
          if (/^[0-9a-fA-F]{4}$/.test(hex)) {
            out += String.fromCharCode(Number.parseInt(hex, 16));
            this.index += 4;
          } else {
            return undefined;
          }
        } else {
          out += escaped;
        }
        this.index += 1;
        continue;
      }
      if (quote === '`' && ch === '$' && this.source[this.index + 1] === '{') {
        return undefined;
      }
      if (ch === quote) {
        this.index += 1;
        return out;
      }
      out += ch;
      this.index += 1;
    }
    return undefined;
  }

  private parseIdentifier(): string | undefined {
    const start = this.index;
    const first = this.peek();
    if (!/[A-Za-z_$]/.test(first)) {
      return undefined;
    }
    this.index += 1;
    while (this.index < this.source.length && /[A-Za-z0-9_$]/.test(this.peek())) {
      this.index += 1;
    }
    return this.source.slice(start, this.index);
  }

  private parseNumber(): number | undefined {
    const slice = this.source.slice(this.index);
    const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(slice);
    if (match === null) {
      return undefined;
    }
    this.index += match[0].length;
    const num = Number(match[0]);
    return Number.isFinite(num) ? num : undefined;
  }

  private parseArray(): readonly unknown[] | undefined {
    this.index += 1;
    const items: unknown[] = [];
    this.skipTrivia();
    while (this.index < this.source.length && this.peek() !== ']') {
      const value = this.parseValue();
      if (value === undefined && !this.lastWasUndefined) {
        return undefined;
      }
      items.push(value);
      this.skipTrivia();
      if (this.peek() === ',') {
        this.index += 1;
        this.skipTrivia();
      } else if (this.peek() !== ']') {
        return undefined;
      }
    }
    if (this.peek() !== ']') {
      return undefined;
    }
    this.index += 1;
    return items;
  }

  private parseObject(): Record<string, unknown> | undefined {
    this.index += 1;
    const result: Record<string, unknown> = {};
    this.skipTrivia();
    while (this.index < this.source.length && this.peek() !== '}') {
      let key: string | undefined;
      const ch = this.peek();
      if (ch === '"' || ch === "'" || ch === '`') {
        key = this.parseString(ch);
      } else {
        key = this.parseIdentifier();
      }
      if (key === undefined) {
        return undefined;
      }
      this.skipTrivia();
      if (this.peek() !== ':') {
        return undefined;
      }
      this.index += 1;
      const value = this.parseValue();
      if (value === undefined && !this.lastWasUndefined) {
        return undefined;
      }
      result[key] = value;
      this.skipTrivia();
      if (this.peek() === ',') {
        this.index += 1;
        this.skipTrivia();
      } else if (this.peek() !== '}') {
        return undefined;
      }
    }
    if (this.peek() !== '}') {
      return undefined;
    }
    this.index += 1;
    return result;
  }

  private lastWasUndefined = false;

  parseValue(): unknown {
    this.lastWasUndefined = false;
    this.skipTrivia();
    const ch = this.peek();
    if (ch === '{') {
      return this.parseObject();
    }
    if (ch === '[') {
      return this.parseArray();
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      return this.parseString(ch);
    }
    if (ch === '-' || /[0-9]/.test(ch)) {
      return this.parseNumber();
    }
    const ident = this.parseIdentifier();
    if (ident === 'true') return true;
    if (ident === 'false') return false;
    if (ident === 'null') return null;
    if (ident === 'undefined') {
      this.lastWasUndefined = true;
      return undefined;
    }
    return undefined;
  }
}

function parseLocalizedText(value: unknown): LocalizedText | undefined {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value;
  }
  if (!isPlainRecord(value)) {
    return undefined;
  }
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string' && entry.trim().length > 0) {
      out[key] = entry;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseHeadTags(value: unknown): HeadTag[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const tags: HeadTag[] = [];
  for (const item of value) {
    if (!isPlainRecord(item) || typeof item['tag'] !== 'string' || item['tag'].length === 0) {
      continue;
    }
    const attrs: Record<string, string | boolean> = {};
    if (isPlainRecord(item['attrs'])) {
      for (const [key, attrValue] of Object.entries(item['attrs'])) {
        if (typeof attrValue === 'string' || typeof attrValue === 'boolean') {
          attrs[key] = attrValue;
        }
      }
    }
    tags.push({
      tag: item['tag'],
      ...(Object.keys(attrs).length > 0 ? { attrs } : {}),
      ...(typeof item['children'] === 'string' ? { children: item['children'] } : {}),
    });
  }
  return tags.length > 0 ? tags : undefined;
}

function parseJsonLdEntries(value: unknown): Readonly<Record<string, unknown>>[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const entries = value.filter((item): item is Record<string, unknown> => isPlainRecord(item));
  return entries.length > 0 ? entries : undefined;
}

/**
 * Parses a literal `export const pageMeta = { ... }` declaration safely without
 * evaluating user code, supporting TS annotations, `as const`, `satisfies`,
 * nested objects, comments, localized text maps, `head`, and `jsonLd`.
 */
export function parseStaticPageMeta(source: string): PageMeta | undefined {
  const match = EXPORT_PAGE_META_PATTERN.exec(source);
  if (match === null) {
    return undefined;
  }
  const parser = new LiteralParser(source, match.index + match[0].length);
  const raw = parser.parseValue();
  if (!isPlainRecord(raw)) {
    return undefined;
  }
  const title = parseLocalizedText(raw['title']);
  if (title === undefined) {
    return undefined;
  }
  const description = parseLocalizedText(raw['description']);
  const layout =
    raw['layout'] === 'page' || raw['layout'] === 'docs' || raw['layout'] === 'bare'
      ? raw['layout']
      : undefined;
  const locales = Array.isArray(raw['locales'])
    ? raw['locales'].filter((item): item is string => typeof item === 'string' && item.length > 0)
    : undefined;
  const head = parseHeadTags(raw['head']);
  const jsonLd = parseJsonLdEntries(raw['jsonLd']);
  const noindex = typeof raw['noindex'] === 'boolean' ? raw['noindex'] : undefined;

  return {
    title,
    ...(description !== undefined ? { description } : {}),
    ...(layout !== undefined ? { layout } : {}),
    ...(locales !== undefined && locales.length > 0 ? { locales } : {}),
    ...(head !== undefined ? { head } : {}),
    ...(jsonLd !== undefined ? { jsonLd } : {}),
    ...(noindex !== undefined ? { noindex } : {}),
  };
}
