import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { scanDocs, type DocRecord } from './content.ts';
import { toLocalizedPath } from './i18n.ts';
import { lowerMdxToMarkdown } from './markdown-lower.ts';
import { extractMarkdownHeadings, stripMarkdownCode } from './mcp-index.ts';
import type { CheckDiagnostic, ResolvedQuireConfig, SidebarItem } from './types.ts';

export interface CheckSourceOptions {
  readonly data?: Readonly<Record<string, unknown>>;
}

const MARKDOWN_LINK_PATTERN = /(!?)\[[^\]]*\]\(\s*(<[^>]+>|[^\s)]+)(?:\s+["'][^"']*["'])?\s*\)/g;
const HTML_HREF_PATTERN = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const SKIPPED_SCHEME_PATTERN = /^(?:https?:|mailto:|tel:|data:|javascript:|vbscript:|\/\/)/i;
const IGNORED_ASSET_EXT_PATTERN = /\.(?:png|jpe?g|webp|gif|svg|ico|css|m?js|woff2?|ttf|pdf|zip)$/i;
const PAGE_FILE_PATTERN = /\.(?:tsx|ts|jsx|js|mdx|md)$/i;

function toPosixRelative(rootDir: string, absPath: string): string {
  return path.relative(rootDir, absPath).split(path.sep).join('/');
}

function normalizeRouteKey(routePath: string): string {
  const leading = routePath.startsWith('/') ? routePath : `/${routePath}`;
  if (leading === '/') {
    return '/';
  }
  return leading.replace(/\/+$/, '') || '/';
}

function stripBasePrefix(pathname: string, config: ResolvedQuireConfig): string {
  if (config.site.base === '/') {
    return pathname;
  }
  const basePrefix = config.site.base.replace(/\/+$/, '');
  if (pathname === basePrefix) {
    return '/';
  }
  if (pathname.startsWith(`${basePrefix}/`)) {
    return pathname.slice(basePrefix.length);
  }
  return pathname;
}

async function listFilesRecursively(dir: string): Promise<string[]> {
  let entries: import('node:fs').Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }

  const out: string[] = [];
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') {
      continue;
    }
    const absPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await listFilesRecursively(absPath)));
    } else if (entry.isFile()) {
      out.push(absPath);
    }
  }
  return out;
}

function normalizeSidebarSlug(raw: string): string {
  const clean = raw.trim().replace(/^\/+|\/+$/g, '');
  return clean === 'index' ? '' : clean;
}

function collectSidebarRefs(
  items: readonly SidebarItem[],
  slugs: Set<string>,
  hrefs: Set<string>,
): void {
  for (const item of items) {
    if (item.slug !== undefined) {
      slugs.add(normalizeSidebarSlug(item.slug));
    }
    if (item.href !== undefined && !SKIPPED_SCHEME_PATTERN.test(item.href)) {
      const cleanHref = item.href.split(/[?#]/)[0] ?? '';
      if (cleanHref.length > 0) {
        hrefs.add(normalizeRouteKey(cleanHref));
      }
    }
    if (item.items !== undefined) {
      collectSidebarRefs(item.items, slugs, hrefs);
    }
  }
}

async function collectPageRoutes(config: ResolvedQuireConfig): Promise<Set<string>> {
  const routes = new Set<string>(['/']);
  const pagesDir = path.resolve(config.rootDir, config.pages.dir);
  const files = await listFilesRecursively(pagesDir);
  for (const absPath of files) {
    const rel = path.relative(pagesDir, absPath).split(path.sep).join('/');
    const baseName = path.basename(rel);
    if (baseName.startsWith('_') || rel.includes('[') || !PAGE_FILE_PATTERN.test(rel)) {
      continue;
    }
    const withoutExt = rel.replace(PAGE_FILE_PATTERN, '');
    const pageRoute =
      withoutExt === 'index'
        ? '/'
        : withoutExt.endsWith('/index')
          ? `/${withoutExt.slice(0, -'/index'.length)}`
          : `/${withoutExt}`;
    routes.add(normalizeRouteKey(pageRoute));
    if (config.i18n) {
      for (const locale of Object.keys(config.i18n.locales)) {
        routes.add(normalizeRouteKey(toLocalizedPath(pageRoute, locale, config)));
      }
    }
  }
  return routes;
}

function resolveDocLinkPath(rawPath: string, doc: DocRecord): string {
  if (rawPath.startsWith('/')) {
    return normalizeRouteKey(rawPath);
  }
  const baseRoute = normalizeRouteKey(doc.routePath);
  const baseDir = doc.markdownPath.endsWith('/index.md')
    ? baseRoute === '/'
      ? '/'
      : `${baseRoute}/`
    : path.posix.dirname(baseRoute === '/' ? '/index' : baseRoute);
  const normalizedBase = baseDir.endsWith('/') ? baseDir : `${baseDir}/`;
  return normalizeRouteKey(path.posix.resolve(normalizedBase, rawPath));
}

function safeDecodeFragment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function checkDocLinks(
  docs: readonly DocRecord[],
  knownRoutes: ReadonlySet<string>,
  anchorsByRoute: ReadonlyMap<string, ReadonlySet<string>>,
  config: ResolvedQuireConfig,
  diagnostics: CheckDiagnostic[],
): void {
  for (const doc of docs) {
    const relFile = toPosixRelative(config.rootDir, doc.filePath);
    const currentKey = normalizeRouteKey(doc.routePath);
    const maskedLines = stripMarkdownCode(doc.body).split('\n');

    for (let lineIndex = 0; lineIndex < maskedLines.length; lineIndex += 1) {
      const line = maskedLines[lineIndex] ?? '';
      const lineNumber = lineIndex + 1;
      const targets: string[] = [];

      MARKDOWN_LINK_PATTERN.lastIndex = 0;
      let mdMatch = MARKDOWN_LINK_PATTERN.exec(line);
      while (mdMatch !== null) {
        const isImage = mdMatch[1] === '!';
        const rawTarget = (mdMatch[2] ?? '').replace(/^<|>$/g, '');
        if (!isImage && rawTarget.length > 0) {
          targets.push(rawTarget);
        }
        mdMatch = MARKDOWN_LINK_PATTERN.exec(line);
      }

      HTML_HREF_PATTERN.lastIndex = 0;
      let hrefMatch = HTML_HREF_PATTERN.exec(line);
      while (hrefMatch !== null) {
        const rawHref = hrefMatch[1] ?? hrefMatch[2] ?? '';
        if (rawHref.length > 0) {
          targets.push(rawHref);
        }
        hrefMatch = HTML_HREF_PATTERN.exec(line);
      }

      for (const target of targets) {
        if (SKIPPED_SCHEME_PATTERN.test(target)) {
          continue;
        }
        const hashIndex = target.indexOf('#');
        const pathWithoutHash = hashIndex === -1 ? target : target.slice(0, hashIndex);
        const rawFragment = hashIndex === -1 ? '' : target.slice(hashIndex + 1);
        const fragment = safeDecodeFragment(rawFragment);
        const pathOnly = pathWithoutHash.split('?')[0] ?? '';

        if (pathOnly.length === 0) {
          if (fragment.length > 0) {
            const localAnchors = anchorsByRoute.get(currentKey);
            if (!localAnchors?.has(fragment)) {
              diagnostics.push({
                code: 'QUIRE-LINK-001',
                severity: 'error',
                file: relFile,
                line: lineNumber,
                message: `Broken anchor link "#${fragment}" in ${relFile}.`,
              });
            }
          }
          continue;
        }

        const stripped = pathOnly.startsWith('/') ? stripBasePrefix(pathOnly, config) : pathOnly;
        if (IGNORED_ASSET_EXT_PATTERN.test(stripped)) {
          continue;
        }

        const targetKey = resolveDocLinkPath(stripped, doc);
        if (!knownRoutes.has(targetKey)) {
          diagnostics.push({
            code: 'QUIRE-LINK-001',
            severity: 'error',
            file: relFile,
            line: lineNumber,
            message: `Broken internal link "${target}" (resolved to "${targetKey}").`,
          });
          continue;
        }

        if (fragment.length > 0) {
          const targetAnchors = anchorsByRoute.get(targetKey);
          if (targetAnchors !== undefined && !targetAnchors.has(fragment)) {
            diagnostics.push({
              code: 'QUIRE-LINK-001',
              severity: 'error',
              file: relFile,
              line: lineNumber,
              message: `Broken anchor link "${target}" (#${fragment} not found on "${targetKey}").`,
            });
          }
        }
      }
    }
  }
}

/**
 * Runs deterministic source-level verification across docs, i18n parity, explicit
 * sidebar coverage, internal links/anchors, MDX lowering, and static/server guards.
 */
export async function checkSource(
  config: ResolvedQuireConfig,
  options?: CheckSourceOptions,
): Promise<readonly CheckDiagnostic[]> {
  const diagnostics: CheckDiagnostic[] = [];
  const data = options?.data ?? config.data;

  if (config.output === 'static') {
    if (config.server.mcp.enabled) {
      diagnostics.push({
        code: 'QUIRE-CFG-001',
        severity: 'error',
        message: 'server.mcp cannot be enabled while output is "static".',
        hint: 'Switch output to "server" with an adapter, or disable server.mcp.',
      });
    }
    if (config.server.markdownNegotiation) {
      diagnostics.push({
        code: 'QUIRE-CFG-001',
        severity: 'error',
        message: 'server.markdownNegotiation cannot be enabled while output is "static".',
        hint: 'Switch output to "server" with an adapter, or disable server.markdownNegotiation.',
      });
    }
    const apiDir = path.resolve(config.rootDir, config.server.apiDir);
    const apiFiles = await listFilesRecursively(apiDir);
    for (const apiFile of apiFiles) {
      const rel = toPosixRelative(config.rootDir, apiFile);
      diagnostics.push({
        code: 'QUIRE-CFG-001',
        severity: 'error',
        file: rel,
        message: `API route "${rel}" is present while output is "static".`,
        hint: 'Switch output to "server" with an adapter, or remove files under server.apiDir.',
      });
    }
  }

  const scanned = await scanDocs(config);
  diagnostics.push(...scanned.diagnostics);

  const docs = scanned.docs;
  if (config.i18n) {
    const defaultLocale = config.i18n.defaultLocale;
    const slugsByLocale = new Map<string, Set<string>>();
    for (const locale of Object.keys(config.i18n.locales)) {
      slugsByLocale.set(locale, new Set());
    }
    for (const doc of docs) {
      slugsByLocale.get(doc.locale)?.add(doc.slug);
    }
    const defaultSlugs = slugsByLocale.get(defaultLocale) ?? new Set<string>();
    for (const [locale, localeSlugs] of slugsByLocale.entries()) {
      if (locale === defaultLocale) {
        continue;
      }
      for (const slug of defaultSlugs) {
        if (!localeSlugs.has(slug)) {
          const display = slug.length === 0 ? 'index' : slug;
          diagnostics.push({
            code: 'QUIRE-I18N-001',
            severity: 'error',
            message: `Missing "${locale}" translation for slug "${display}" (present in "${defaultLocale}").`,
          });
        }
      }
      for (const slug of localeSlugs) {
        if (!defaultSlugs.has(slug)) {
          const display = slug.length === 0 ? 'index' : slug;
          diagnostics.push({
            code: 'QUIRE-I18N-001',
            severity: 'error',
            message: `Extra "${locale}" slug "${display}" has no "${defaultLocale}" counterpart.`,
          });
        }
      }
    }
  }

  if (config.docs.sidebar !== 'auto') {
    const sidebarSlugs = new Set<string>();
    const sidebarHrefs = new Set<string>();
    for (const group of config.docs.sidebar) {
      collectSidebarRefs(group.items, sidebarSlugs, sidebarHrefs);
    }
    const defaultLocale = config.i18n?.defaultLocale ?? 'en';
    for (const doc of docs) {
      const normalizedSlug = normalizeSidebarSlug(doc.slug);
      const routeKey = normalizeRouteKey(doc.routePath);
      const defaultRouteKey = config.i18n
        ? normalizeRouteKey(toLocalizedPath(doc.routePath, defaultLocale, config))
        : routeKey;
      if (
        !sidebarSlugs.has(normalizedSlug) &&
        !sidebarHrefs.has(routeKey) &&
        !sidebarHrefs.has(defaultRouteKey)
      ) {
        diagnostics.push({
          code: 'QUIRE-SIDEBAR-001',
          severity: 'error',
          file: toPosixRelative(config.rootDir, doc.filePath),
          message: `Orphan doc "${doc.slug || 'index'}" (${doc.locale}) is not referenced in docs.sidebar.`,
        });
      }
    }
  }

  const knownRoutes = await collectPageRoutes(config);
  if (config.ai.llmsTxt) {
    knownRoutes.add('/llms.txt');
  }
  if (config.ai.llmsFullTxt) {
    knownRoutes.add('/llms-full.txt');
  }
  if (config.ai.perLocaleLlms && config.i18n) {
    for (const locale of Object.keys(config.i18n.locales)) {
      if (locale === config.i18n.defaultLocale) {
        continue;
      }
      if (config.ai.llmsTxt) {
        knownRoutes.add(`/${locale}/llms.txt`);
      }
      if (config.ai.llmsFullTxt) {
        knownRoutes.add(`/${locale}/llms-full.txt`);
      }
    }
  }
  if (config.seo.sitemap) {
    knownRoutes.add('/sitemap.xml');
  }
  if (config.seo.robots) {
    knownRoutes.add('/robots.txt');
  }
  knownRoutes.add('/mcp-index.json');

  const anchorsByRoute = new Map<string, Set<string>>();
  for (const doc of docs) {
    const routeKey = normalizeRouteKey(doc.routePath);
    knownRoutes.add(routeKey);
    knownRoutes.add(normalizeRouteKey(doc.markdownPath));
    const headingIds = new Set(extractMarkdownHeadings(doc.body).map((heading) => heading.id));
    anchorsByRoute.set(routeKey, headingIds);
  }

  checkDocLinks(docs, knownRoutes, anchorsByRoute, config, diagnostics);

  if (config.ai.llmsTxt || config.ai.llmsFullTxt || config.ai.markdownMirrors) {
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
    }
  }

  return diagnostics;
}
