import path from 'node:path';
import type { DocRecord } from './content.ts';
import { resolveLocalizedText } from './i18n.ts';
import { lowerMdxToMarkdown } from './markdown-lower.ts';
import {
  buildMcpDocsIndex,
  extractMarkdownHeadings,
  type McpDocEntry,
  type McpDocsIndex,
} from './mcp-index.ts';
import { resolveSidebar } from './sidebar.ts';
import type { CheckDiagnostic, ResolvedQuireConfig, SidebarGroup, SidebarItem } from './types.ts';

export interface BuildAiOutputsResult {
  readonly files: ReadonlyMap<string, string>;
  readonly mcpIndex: McpDocsIndex;
  readonly diagnostics: readonly CheckDiagnostic[];
}

function toPosixRelative(rootDir: string, filePath: string): string {
  const rel = path.relative(rootDir, filePath).split(path.sep).join('/');
  return rel.startsWith('..') ? path.basename(filePath) : rel;
}

function joinWithBase(pathname: string, config: ResolvedQuireConfig): string {
  const leading = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const basePrefix = config.site.base === '/' ? '' : config.site.base.replace(/\/+$/, '');
  const combined =
    basePrefix.length === 0
      ? leading
      : leading === '/'
        ? config.site.base
        : `${basePrefix}${leading}`;
  return combined;
}

function formatSiteUrl(pathname: string, config: ResolvedQuireConfig): string {
  const fullPath = joinWithBase(pathname, config);
  if (config.site.url === undefined) {
    return fullPath;
  }
  const origin = config.site.url.replace(/\/+$/, '');
  return `${origin}${fullPath}`;
}

function ensureTrailingNewline(text: string): string {
  return text.endsWith('\n') ? text : `${text}\n`;
}

function formatMirrorMarkdown(doc: DocRecord, loweredBody: string): string {
  const trimmed = loweredBody.trim();
  if (/^#\s+/.test(trimmed)) {
    return ensureTrailingNewline(trimmed);
  }
  const header = `# ${doc.title}\n\n${doc.description}`;
  return trimmed.length > 0 ? `${header}\n\n${trimmed}\n` : `${header}\n`;
}

function stripLeadingH1(markdown: string): string {
  return markdown.replace(/^#\s+[^\n]*(?:\r?\n){1,2}/, '').trim();
}

function collectSidebarDocs(
  sidebar: readonly SidebarGroup[],
  docsByRoute: ReadonlyMap<string, DocRecord>,
  docsBySlug: ReadonlyMap<string, DocRecord>,
  allLocaleDocs: readonly DocRecord[],
): readonly DocRecord[] {
  const ordered: DocRecord[] = [];
  const seen = new Set<string>();

  const visitItems = (items: readonly SidebarItem[]): void => {
    for (const item of items) {
      const matched =
        (item.href !== undefined ? docsByRoute.get(item.href) : undefined) ??
        (item.slug !== undefined
          ? docsBySlug.get(item.slug === 'index' ? '' : item.slug)
          : undefined);
      if (matched !== undefined && !seen.has(matched.routePath)) {
        seen.add(matched.routePath);
        ordered.push(matched);
      }
      if (item.items !== undefined) {
        visitItems(item.items);
      }
    }
  };

  for (const group of sidebar) {
    visitItems(group.items);
  }

  for (const doc of allLocaleDocs) {
    if (!seen.has(doc.routePath)) {
      seen.add(doc.routePath);
      ordered.push(doc);
    }
  }

  return ordered;
}

function renderSidebarListLines(
  items: readonly SidebarItem[],
  docsByRoute: ReadonlyMap<string, DocRecord>,
  docsBySlug: ReadonlyMap<string, DocRecord>,
  config: ResolvedQuireConfig,
  locale: string,
  defaultLocale: string,
  seenRoutes: Set<string>,
  depth = 0,
): string[] {
  const indent = '  '.repeat(depth);
  const lines: string[] = [];

  for (const item of items) {
    const title = resolveLocalizedText(item.title, locale, defaultLocale);
    const matched =
      (item.href !== undefined ? docsByRoute.get(item.href) : undefined) ??
      (item.slug !== undefined
        ? docsBySlug.get(item.slug === 'index' ? '' : item.slug)
        : undefined);
    if (matched !== undefined) {
      seenRoutes.add(matched.routePath);
      const targetPath = config.ai.markdownMirrors ? matched.markdownPath : matched.routePath;
      const url = formatSiteUrl(targetPath, config);
      lines.push(`${indent}- [${title}](${url}): ${matched.description}`);
    } else if (item.href !== undefined) {
      const href =
        item.href.startsWith('http://') || item.href.startsWith('https://')
          ? item.href
          : formatSiteUrl(item.href, config);
      lines.push(`${indent}- [${title}](${href})`);
    } else {
      lines.push(`${indent}- ${title}`);
    }

    if (item.items !== undefined && item.items.length > 0) {
      lines.push(
        ...renderSidebarListLines(
          item.items,
          docsByRoute,
          docsBySlug,
          config,
          locale,
          defaultLocale,
          seenRoutes,
          depth + 1,
        ),
      );
    }
  }

  return lines;
}

function buildLlmsTxt(
  locale: string,
  localeDocs: readonly DocRecord[],
  sidebar: readonly SidebarGroup[],
  config: ResolvedQuireConfig,
  isDefaultLocale: boolean,
): string {
  const localeConfig = config.i18n?.locales[locale];
  const summary =
    (isDefaultLocale ? config.ai.summary : localeConfig?.description) ??
    config.ai.summary ??
    config.site.description;
  const lines: string[] = [`# ${config.site.title}`];

  if (summary.trim().length > 0) {
    lines.push('', `> ${summary.trim()}`);
  }

  if (config.ai.portalLinks.length > 0) {
    lines.push('', '## Links', '');
    for (const link of config.ai.portalLinks) {
      const suffix = link.description ? `: ${link.description}` : '';
      lines.push(`- [${link.title}](${link.url})${suffix}`);
    }
  }

  const docsByRoute = new Map(localeDocs.map((doc) => [doc.routePath, doc]));
  const docsBySlug = new Map(localeDocs.map((doc) => [doc.slug, doc]));
  const seenRoutes = new Set<string>();

  const defaultLocale = config.i18n?.defaultLocale ?? 'en';
  lines.push('', '## Documentation');
  for (const group of sidebar) {
    const groupLines = renderSidebarListLines(
      group.items,
      docsByRoute,
      docsBySlug,
      config,
      locale,
      defaultLocale,
      seenRoutes,
    );
    if (groupLines.length > 0) {
      const groupTitle = resolveLocalizedText(group.title, locale, defaultLocale);
      lines.push('', `### ${groupTitle}`, '', ...groupLines);
    }
  }

  const unlisted = localeDocs.filter((doc) => !seenRoutes.has(doc.routePath));
  if (unlisted.length > 0) {
    lines.push('', '### Additional Pages', '');
    for (const doc of unlisted) {
      const targetPath = config.ai.markdownMirrors ? doc.markdownPath : doc.routePath;
      lines.push(`- [${doc.title}](${formatSiteUrl(targetPath, config)}): ${doc.description}`);
    }
  }

  const optionalLines: string[] = [];
  if (config.ai.llmsFullTxt) {
    const fullPath = isDefaultLocale ? '/llms-full.txt' : `/${locale}/llms-full.txt`;
    optionalLines.push(`- [Full Documentation](${formatSiteUrl(fullPath, config)})`);
  }
  if (config.ai.perLocaleLlms && config.i18n) {
    for (const [otherCode, otherMeta] of Object.entries(config.i18n.locales)) {
      if (otherCode === locale) {
        continue;
      }
      const otherLlmsPath =
        otherCode === config.i18n.defaultLocale ? '/llms.txt' : `/${otherCode}/llms.txt`;
      optionalLines.push(
        `- [${otherMeta.label} (${otherCode})](${formatSiteUrl(otherLlmsPath, config)})`,
      );
    }
  }

  if (optionalLines.length > 0) {
    lines.push('', '## Optional', '', ...optionalLines);
  }

  return ensureTrailingNewline(lines.join('\n'));
}

function buildLlmsFullTxt(
  locale: string,
  localeDocs: readonly DocRecord[],
  sidebar: readonly SidebarGroup[],
  loweredByRoute: ReadonlyMap<string, string>,
  config: ResolvedQuireConfig,
  isDefaultLocale: boolean,
): string {
  const localeConfig = config.i18n?.locales[locale];
  const summary =
    (isDefaultLocale ? config.ai.summary : localeConfig?.description) ??
    config.ai.summary ??
    config.site.description;
  const headerLines = [`# ${config.site.title}`];
  if (summary.trim().length > 0) {
    headerLines.push('', `> ${summary.trim()}`);
  }

  const docsByRoute = new Map(localeDocs.map((doc) => [doc.routePath, doc]));
  const docsBySlug = new Map(localeDocs.map((doc) => [doc.slug, doc]));
  const ordered = collectSidebarDocs(sidebar, docsByRoute, docsBySlug, localeDocs);

  const sections = ordered.map((doc) => {
    const lowered = loweredByRoute.get(doc.routePath) ?? '';
    const body = stripLeadingH1(lowered);
    const docUrl = formatSiteUrl(doc.routePath, config);
    const parts = [`## ${doc.title}`, '', `Source: ${docUrl}`];
    if (config.ai.markdownMirrors) {
      parts.push(`Markdown: ${formatSiteUrl(doc.markdownPath, config)}`);
    }
    if (body.length > 0) {
      parts.push('', body);
    }
    return parts.join('\n');
  });

  if (sections.length === 0) {
    return ensureTrailingNewline(headerLines.join('\n'));
  }
  return ensureTrailingNewline(
    `${headerLines.join('\n')}\n\n---\n\n${sections.join('\n\n---\n\n')}`,
  );
}

/**
 * Generates static AI discovery artifacts (`llms.txt`, `llms-full.txt`, optional per-locale
 * `llms*.txt`, every `<doc>.md` mirror using `doc.markdownPath`, and `mcp-index.json`).
 */
export function buildAiOutputs(
  docs: readonly DocRecord[],
  sidebar: readonly SidebarGroup[],
  config: ResolvedQuireConfig,
  data: Readonly<Record<string, unknown>> = {},
): BuildAiOutputsResult {
  const files = new Map<string, string>();
  const diagnostics: CheckDiagnostic[] = [];
  const loweredByRoute = new Map<string, string>();
  const mcpEntries: McpDocEntry[] = [];

  for (const doc of docs) {
    const lowered = lowerMdxToMarkdown(doc.body, {
      data,
      locale: doc.locale,
      slug: doc.slug,
      frontmatter: doc.frontmatter,
      markdownRenderers: config.mdx.markdownRenderers,
      filePath: toPosixRelative(config.rootDir, doc.filePath),
    });
    diagnostics.push(...lowered.diagnostics);

    const mirrorMarkdown = formatMirrorMarkdown(doc, lowered.markdown);
    loweredByRoute.set(doc.routePath, mirrorMarkdown);

    if (config.ai.markdownMirrors) {
      files.set(doc.markdownPath, mirrorMarkdown);
    }

    mcpEntries.push({
      locale: doc.locale,
      slug: doc.slug,
      title: doc.title,
      description: doc.description,
      url: formatSiteUrl(doc.routePath, config),
      markdownPath: doc.markdownPath,
      markdown: mirrorMarkdown,
      headings: extractMarkdownHeadings(mirrorMarkdown),
    });
  }

  const defaultLocale = config.i18n?.defaultLocale ?? 'en';
  const defaultDocs = config.i18n ? docs.filter((doc) => doc.locale === defaultLocale) : docs;

  if (config.ai.llmsTxt) {
    files.set('/llms.txt', buildLlmsTxt(defaultLocale, defaultDocs, sidebar, config, true));
  }
  if (config.ai.llmsFullTxt) {
    files.set(
      '/llms-full.txt',
      buildLlmsFullTxt(defaultLocale, defaultDocs, sidebar, loweredByRoute, config, true),
    );
  }

  if (config.ai.perLocaleLlms && config.i18n) {
    for (const locale of Object.keys(config.i18n.locales)) {
      if (locale === defaultLocale) {
        continue;
      }
      const localeDocs = docs.filter((doc) => doc.locale === locale);
      const localeSidebar = resolveSidebar(localeDocs, config, { locale });
      if (config.ai.llmsTxt) {
        files.set(
          `/${locale}/llms.txt`,
          buildLlmsTxt(locale, localeDocs, localeSidebar, config, false),
        );
      }
      if (config.ai.llmsFullTxt) {
        files.set(
          `/${locale}/llms-full.txt`,
          buildLlmsFullTxt(locale, localeDocs, localeSidebar, loweredByRoute, config, false),
        );
      }
    }
  }

  const mcpIndex = buildMcpDocsIndex(mcpEntries, config);
  files.set('/mcp-index.json', ensureTrailingNewline(JSON.stringify(mcpIndex, null, 2)));

  return { files, mcpIndex, diagnostics };
}
