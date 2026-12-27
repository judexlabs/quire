import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  checkAiTextFile,
  checkHygiene,
  checkMcpIndexHygiene,
  stripNonContentHtml,
} from './check-built-hygiene.ts';
import { scanDocs } from './content.ts';
import type { CheckDiagnostic, ResolvedQuireConfig } from './types.ts';

const SKIPPED_SCHEME_PATTERN = /^(?:https?:|mailto:|tel:|data:|javascript:|vbscript:|\/\/)/i;
const HTML_ID_PATTERN = /\bid\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
const HTML_HREF_TAG_PATTERN = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const UNUSED_PAGEFIND_UI_PATTERN =
  /^(?:pagefind-ui\..+|pagefind-modular-ui\..+|pagefind-component-ui\..+|pagefind-highlight\.js)$/;

async function pathExistsAsFile(absPath: string): Promise<boolean> {
  try {
    return (await stat(absPath)).isFile();
  } catch {
    return false;
  }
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
    const absPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await listFilesRecursively(absPath)));
    } else if (entry.isFile()) {
      out.push(absPath);
    }
  }
  return out;
}

function toPosixRel(distDir: string, absPath: string): string {
  return path.relative(distDir, absPath).split(path.sep).join('/');
}

function normalizeRouteKey(routePath: string): string {
  const leading = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return leading === '/' ? '/' : leading.replace(/\/+$/, '') || '/';
}

function htmlRelToRouteKey(relPath: string): string {
  if (relPath === 'index.html') {
    return '/';
  }
  if (relPath.endsWith('/index.html')) {
    return normalizeRouteKey(`/${relPath.slice(0, -'/index.html'.length)}`);
  }
  if (relPath.endsWith('.html')) {
    return normalizeRouteKey(`/${relPath.slice(0, -'.html'.length)}`);
  }
  return normalizeRouteKey(`/${relPath}`);
}

function decodeBasicHtmlEntities(value: string): string {
  return value
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&#x27;', "'");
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

function safeDecodeFragment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Verifies built static artifacts in `distDir`: flat `404.html`, internal HTML links/anchors,
 * AI markdown/llms leak checks, machine/localhost hygiene, SEO files, and Pagefind output.
 */
export async function checkBuilt(
  config: ResolvedQuireConfig,
  distDir: string,
): Promise<readonly CheckDiagnostic[]> {
  const resolvedDist = path.resolve(distDir);
  const diagnostics: CheckDiagnostic[] = [];

  let distExists = false;
  try {
    distExists = (await stat(resolvedDist)).isDirectory();
  } catch {
    distExists = false;
  }
  if (!distExists) {
    return [
      {
        code: 'QUIRE-BUILD-001',
        severity: 'error',
        file: toPosixRel(config.rootDir, resolvedDist),
        message: `Build output directory "${toPosixRel(config.rootDir, resolvedDist)}" does not exist.`,
      },
    ];
  }

  const flat404 = path.join(resolvedDist, '404.html');
  const nested404 = path.join(resolvedDist, '404', 'index.html');
  if (!(await pathExistsAsFile(flat404))) {
    diagnostics.push({
      code: 'QUIRE-BUILD-001',
      severity: 'error',
      file: '404.html',
      message: 'Missing required flat 404.html in build output.',
    });
  }
  if (await pathExistsAsFile(nested404)) {
    diagnostics.push({
      code: 'QUIRE-BUILD-001',
      severity: 'error',
      file: '404/index.html',
      message: 'Nested 404/index.html must not exist; emit flat 404.html instead.',
    });
  }

  const allFiles = await listFilesRecursively(resolvedDist);
  const knownFiles = new Set<string>();
  const htmlContents = new Map<string, string>();
  const anchorsByRoute = new Map<string, Set<string>>();

  for (const absPath of allFiles) {
    const rel = toPosixRel(resolvedDist, absPath);
    knownFiles.add(`/${rel}`);
    if (rel.endsWith('.html')) {
      const content = await readFile(absPath, 'utf8');
      htmlContents.set(rel, content);
      const routeKey = htmlRelToRouteKey(rel);
      const idSource = stripNonContentHtml(content, true);
      const ids = new Set<string>();
      HTML_ID_PATTERN.lastIndex = 0;
      let idMatch = HTML_ID_PATTERN.exec(idSource);
      while (idMatch !== null) {
        const id = decodeBasicHtmlEntities(idMatch[1] ?? idMatch[2] ?? '').trim();
        if (id.length > 0) {
          ids.add(id);
        }
        idMatch = HTML_ID_PATTERN.exec(idSource);
      }
      anchorsByRoute.set(routeKey, ids);
    }
  }

  for (const [rel, content] of htmlContents.entries()) {
    checkHygiene(rel, content, true, diagnostics);

    const routeKey = htmlRelToRouteKey(rel);
    const linkSource = stripNonContentHtml(content, false);
    HTML_HREF_TAG_PATTERN.lastIndex = 0;
    let hrefMatch = HTML_HREF_TAG_PATTERN.exec(linkSource);
    while (hrefMatch !== null) {
      const rawHref = decodeBasicHtmlEntities(hrefMatch[1] ?? hrefMatch[2] ?? '').trim();
      hrefMatch = HTML_HREF_TAG_PATTERN.exec(linkSource);

      if (rawHref.length === 0 || SKIPPED_SCHEME_PATTERN.test(rawHref)) {
        continue;
      }

      const hashIndex = rawHref.indexOf('#');
      const pathWithoutHash = hashIndex === -1 ? rawHref : rawHref.slice(0, hashIndex);
      const rawFragment = hashIndex === -1 ? '' : rawHref.slice(hashIndex + 1);
      const fragment = safeDecodeFragment(rawFragment);
      const pathOnly = pathWithoutHash.split('?')[0] ?? '';

      if (pathOnly.length === 0) {
        if (fragment.length > 0 && !anchorsByRoute.get(routeKey)?.has(fragment)) {
          diagnostics.push({
            code: 'QUIRE-LINK-001',
            severity: 'error',
            file: rel,
            message: `Broken anchor link "#${fragment}" in built HTML "${rel}".`,
          });
        }
        continue;
      }

      let stripped: string;
      if (pathOnly.startsWith('/')) {
        stripped = stripBasePrefix(pathOnly, config);
      } else {
        const rawBase =
          rel.endsWith('/index.html') || rel === 'index.html'
            ? routeKey === '/'
              ? '/'
              : `${routeKey}/`
            : path.posix.dirname(`/${rel}`);
        const baseDir = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
        stripped = path.posix.resolve(baseDir, pathOnly);
      }
      const targetKey = normalizeRouteKey(stripped);

      const isKnownHtmlRoute = anchorsByRoute.has(targetKey);
      const isKnownStaticFile = knownFiles.has(stripped) || knownFiles.has(targetKey);
      if (!isKnownHtmlRoute && !isKnownStaticFile) {
        diagnostics.push({
          code: 'QUIRE-LINK-001',
          severity: 'error',
          file: rel,
          message: `Broken internal link "${rawHref}" in built HTML "${rel}".`,
        });
        continue;
      }

      if (
        fragment.length > 0 &&
        isKnownHtmlRoute &&
        !anchorsByRoute.get(targetKey)?.has(fragment)
      ) {
        diagnostics.push({
          code: 'QUIRE-LINK-001',
          severity: 'error',
          file: rel,
          message: `Broken anchor link "${rawHref}" (#${fragment} not found on "${targetKey}").`,
        });
      }
    }
  }

  const requiredAiFiles: string[] = [];
  if (config.ai.llmsTxt) {
    requiredAiFiles.push('llms.txt');
  }
  if (config.ai.llmsFullTxt) {
    requiredAiFiles.push('llms-full.txt');
  }
  if (config.ai.perLocaleLlms && config.i18n) {
    for (const locale of Object.keys(config.i18n.locales)) {
      if (locale === config.i18n.defaultLocale) {
        continue;
      }
      if (config.ai.llmsTxt) {
        requiredAiFiles.push(`${locale}/llms.txt`);
      }
      if (config.ai.llmsFullTxt) {
        requiredAiFiles.push(`${locale}/llms-full.txt`);
      }
    }
  }
  for (const requiredRel of requiredAiFiles) {
    if (!knownFiles.has(`/${requiredRel}`)) {
      diagnostics.push({
        code: 'QUIRE-AI-001',
        severity: 'error',
        file: requiredRel,
        message: `Missing required AI artifact "${requiredRel}" in build output.`,
      });
    }
  }

  if (config.ai.markdownMirrors) {
    const scanned = await scanDocs(config);
    for (const doc of scanned.docs) {
      const mirrorRel = doc.markdownPath.replace(/^\/+/, '');
      if (!knownFiles.has(`/${mirrorRel}`)) {
        diagnostics.push({
          code: 'QUIRE-AI-001',
          severity: 'error',
          file: mirrorRel,
          message: `Missing required Markdown mirror "${mirrorRel}" in build output.`,
        });
      }
    }
  }

  for (const absPath of allFiles) {
    const rel = toPosixRel(resolvedDist, absPath);
    const baseName = path.basename(rel);
    if (rel.endsWith('.md') || baseName === 'llms.txt' || baseName === 'llms-full.txt') {
      const content = await readFile(absPath, 'utf8');
      checkAiTextFile(rel, content, diagnostics);
      checkHygiene(rel, content, false, diagnostics);
    } else if (rel === 'sitemap.xml' || rel === 'robots.txt') {
      const content = await readFile(absPath, 'utf8');
      checkHygiene(rel, content, false, diagnostics);
    } else if (rel === 'mcp-index.json') {
      const content = await readFile(absPath, 'utf8');
      checkMcpIndexHygiene(rel, content, diagnostics);
    }
  }

  if (config.seo.sitemap) {
    const sitemapPath = path.join(resolvedDist, 'sitemap.xml');
    if (!(await pathExistsAsFile(sitemapPath))) {
      diagnostics.push({
        code: 'QUIRE-SEO-001',
        severity: 'error',
        file: 'sitemap.xml',
        message: 'Missing required sitemap.xml in build output.',
      });
    } else {
      const content = await readFile(sitemapPath, 'utf8');
      if (!content.includes('<urlset')) {
        diagnostics.push({
          code: 'QUIRE-SEO-001',
          severity: 'error',
          file: 'sitemap.xml',
          message: 'sitemap.xml does not contain a <urlset> root element.',
        });
      }
    }
  }

  if (config.seo.robots) {
    const robotsPath = path.join(resolvedDist, 'robots.txt');
    if (!(await pathExistsAsFile(robotsPath))) {
      diagnostics.push({
        code: 'QUIRE-SEO-001',
        severity: 'error',
        file: 'robots.txt',
        message: 'Missing required robots.txt in build output.',
      });
    } else {
      const content = await readFile(robotsPath, 'utf8');
      if (!content.includes('User-agent:')) {
        diagnostics.push({
          code: 'QUIRE-SEO-001',
          severity: 'error',
          file: 'robots.txt',
          message: 'robots.txt is missing a User-agent directive.',
        });
      }
    }
  }

  if (config.search.provider === 'pagefind') {
    const pagefindDir = path.join(resolvedDist, 'pagefind');
    if (!(await pathExistsAsFile(path.join(pagefindDir, 'pagefind.js')))) {
      diagnostics.push({
        code: 'QUIRE-SEARCH-001',
        severity: 'error',
        file: 'pagefind/pagefind.js',
        message: 'Missing Pagefind runtime bundle (pagefind/pagefind.js) in build output.',
      });
    } else {
      const pagefindFiles = await listFilesRecursively(pagefindDir);
      for (const file of pagefindFiles) {
        const name = path.basename(file);
        if (UNUSED_PAGEFIND_UI_PATTERN.test(name)) {
          diagnostics.push({
            code: 'QUIRE-SEARCH-001',
            severity: 'warning',
            file: toPosixRel(resolvedDist, file),
            message: `Unused Pagefind UI asset "${name}" was not pruned.`,
          });
        }
      }
    }
  }

  return diagnostics;
}
