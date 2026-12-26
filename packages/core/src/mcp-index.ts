import GithubSlugger from 'github-slugger';
import type { ResolvedQuireConfig } from './types.ts';

export interface McpDocHeading {
  readonly id: string;
  readonly text: string;
  readonly depth: number;
}

export interface McpDocEntry {
  readonly locale: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly url: string;
  readonly markdownPath: string;
  readonly markdown: string;
  readonly headings: readonly McpDocHeading[];
}

export interface McpDocsIndex {
  readonly version: 1;
  readonly siteTitle: string;
  readonly siteDescription: string;
  readonly siteUrl?: string;
  readonly defaultLocale: string;
  readonly locales: readonly string[];
  readonly docs: readonly McpDocEntry[];
}

const FENCE_OPEN_PATTERN = /^[ \t]{0,3}(`{3,}|~{3,})/;
const ATX_HEADING_PATTERN = /^[ \t]{0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/;

function maskInlineCode(line: string): string {
  let result = '';
  let index = 0;

  while (index < line.length) {
    if (line[index] !== '`') {
      result += line[index] ?? '';
      index += 1;
      continue;
    }

    let tickCount = 0;
    while (index + tickCount < line.length && line[index + tickCount] === '`') {
      tickCount += 1;
    }

    const closeToken = '`'.repeat(tickCount);
    let searchIndex = index + tickCount;
    let closeIndex = -1;
    while (searchIndex < line.length) {
      const candidate = line.indexOf(closeToken, searchIndex);
      if (candidate === -1) {
        break;
      }
      const before = candidate > 0 ? line[candidate - 1] : '';
      const after = line[candidate + tickCount] ?? '';
      if (before !== '`' && after !== '`') {
        closeIndex = candidate;
        break;
      }
      searchIndex = candidate + 1;
    }

    if (closeIndex === -1) {
      result += closeToken;
      index += tickCount;
      continue;
    }

    const spanLength = closeIndex + tickCount - index;
    result += ' '.repeat(spanLength);
    index = closeIndex + tickCount;
  }

  return result;
}

/**
 * Masks fenced code blocks (backticks or tildes with matching char and length)
 * and inline code spans while preserving exact line numbers.
 */
export function stripMarkdownCode(source: string): string {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const output: string[] = [];
  let activeFenceChar: '`' | '~' | undefined;
  let activeFenceLength = 0;

  for (const line of lines) {
    if (activeFenceChar !== undefined) {
      const closePattern = new RegExp(
        `^[ \\t]{0,3}${activeFenceChar}{${activeFenceLength},}[ \\t]*$`,
      );
      if (closePattern.test(line)) {
        activeFenceChar = undefined;
        activeFenceLength = 0;
      }
      output.push('');
      continue;
    }

    const openMatch = FENCE_OPEN_PATTERN.exec(line);
    if (openMatch !== null) {
      const fence = openMatch[1] ?? '';
      const fenceChar = fence[0] === '~' ? '~' : '`';
      const rest = line.slice(openMatch[0].length);
      if (fenceChar === '~' || !rest.includes('`')) {
        activeFenceChar = fenceChar;
        activeFenceLength = fence.length;
        output.push('');
        continue;
      }
    }

    output.push(maskInlineCode(line));
  }

  return output.join('\n');
}

function toPlainHeadingText(rawText: string): string {
  return rawText
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/(\*\*)(.+?)\1/g, '$2')
    .replace(/(\*)(.+?)\1/g, '$2')
    .replace(/(^|[^\p{L}\p{N}_])(__)(.+?)\2(?=$|[^\p{L}\p{N}_])/gu, '$1$3')
    .replace(/(^|[^\p{L}\p{N}_])(_)(.+?)\2(?=$|[^\p{L}\p{N}_])/gu, '$1$3')
    .trim();
}

/**
 * Extracts ATX headings outside fenced code blocks with `github-slugger` IDs
 * matching `rehype-slug` output.
 */
export function extractMarkdownHeadings(markdown: string): readonly McpDocHeading[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const slugger = new GithubSlugger();
  const headings: McpDocHeading[] = [];
  let activeFenceChar: '`' | '~' | undefined;
  let activeFenceLength = 0;

  for (const line of lines) {
    if (activeFenceChar !== undefined) {
      const closePattern = new RegExp(
        `^[ \\t]{0,3}${activeFenceChar}{${activeFenceLength},}[ \\t]*$`,
      );
      if (closePattern.test(line)) {
        activeFenceChar = undefined;
        activeFenceLength = 0;
      }
      continue;
    }

    const openMatch = FENCE_OPEN_PATTERN.exec(line);
    if (openMatch !== null) {
      const fence = openMatch[1] ?? '';
      const fenceChar = fence[0] === '~' ? '~' : '`';
      const rest = line.slice(openMatch[0].length);
      if (fenceChar === '~' || !rest.includes('`')) {
        activeFenceChar = fenceChar;
        activeFenceLength = fence.length;
        continue;
      }
    }

    const match = ATX_HEADING_PATTERN.exec(line);
    if (match === null) {
      continue;
    }
    const hashes = match[1] ?? '#';
    const text = toPlainHeadingText(match[2] ?? '');
    if (text.length === 0) {
      continue;
    }
    headings.push({
      id: slugger.slug(text),
      text,
      depth: hashes.length,
    });
  }

  return headings;
}

/**
 * Builds the deterministic `mcp-index.json` payload across all documentation locales.
 */
export function buildMcpDocsIndex(
  entries: readonly McpDocEntry[],
  config: ResolvedQuireConfig,
): McpDocsIndex {
  const defaultLocale = config.i18n?.defaultLocale ?? 'en';
  const locales = config.i18n ? Object.keys(config.i18n.locales) : [defaultLocale];

  return {
    version: 1,
    siteTitle: config.site.title,
    siteDescription: config.site.description,
    ...(config.site.url !== undefined ? { siteUrl: config.site.url.replace(/\/+$/, '') } : {}),
    defaultLocale,
    locales,
    docs: entries,
  };
}
