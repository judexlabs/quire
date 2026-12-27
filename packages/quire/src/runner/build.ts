import { existsSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  QuireConfigError,
  buildAiOutputs,
  buildPagefindIndex,
  buildRobotsTxt,
  buildSitemapXml,
  resolveSidebar,
  scanDocs,
  toLocalizedPath,
  type CanonicalRouteEntry,
  type CheckDiagnostic,
  type DocRecord,
  type ResolvedQuireConfig,
  type SidebarGroup,
} from '@judexlabs/quire-core';
import { createBuilder } from 'vite';
import { discoverCustomPages, type ShellPageSpec } from '../shell-discovery.ts';
import { generateQuireShell } from '../shell-gen.ts';
import { assertStaticServerBoundary, formatDiagnostic, loadQuireProject } from './context.ts';

export interface QuireBuildOptions {
  readonly rootDir?: string;
  readonly base?: string;
}

function failOnErrors(diagnostics: readonly CheckDiagnostic[], phase: string): void {
  const errors = diagnostics.filter((item) => item.severity === 'error');
  if (errors.length === 0) {
    return;
  }
  for (const diagnostic of diagnostics) {
    console.error(formatDiagnostic(diagnostic));
  }
  const first = errors[0];
  throw new QuireConfigError(
    first?.code ?? 'QUIRE-BUILD-001',
    `${phase} failed with ${errors.length} error(s).`,
  );
}

function resolveAllLocales(config: ResolvedQuireConfig): readonly string[] {
  return config.i18n ? Object.keys(config.i18n.locales) : ['en'];
}

function resolveSidebarsByLocale(
  docs: readonly DocRecord[],
  config: ResolvedQuireConfig,
): Record<string, readonly SidebarGroup[]> {
  const sidebars: Record<string, readonly SidebarGroup[]> = {};
  for (const locale of resolveAllLocales(config)) {
    sidebars[locale] = resolveSidebar(docs, config, { locale });
  }
  return sidebars;
}

function buildCanonicalRoutes(
  docs: readonly DocRecord[],
  pages: readonly ShellPageSpec[],
  config: ResolvedQuireConfig,
): CanonicalRouteEntry[] {
  const routes: CanonicalRouteEntry[] = docs.map((doc) => ({
    path: doc.routePath,
    locale: doc.locale,
  }));
  const locales = resolveAllLocales(config);
  for (const page of pages) {
    if (page.meta?.noindex === true || page.isDynamic) {
      continue;
    }
    const targetLocales = page.meta?.locales ?? locales;
    for (const locale of targetLocales) {
      if (!locales.includes(locale)) {
        continue;
      }
      routes.push({
        path: toLocalizedPath(page.routePath, locale, config),
        locale,
      });
    }
  }
  return routes;
}

function buildStaticHeadersFile(config: ResolvedQuireConfig): string {
  const assetsPattern = config.site.base === '/' ? '/assets/*' : `${config.site.base}assets/*`;
  return [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  X-Frame-Options: DENY',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '',
    assetsPattern,
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
  ].join('\n');
}

async function writeStaticFile(
  outDir: string,
  relOrLeading: string,
  content: string,
): Promise<void> {
  const cleanRel = relOrLeading.replace(/^\/+/, '');
  const targetPath = path.join(outDir, cleanRel);
  await mkdir(path.dirname(targetPath), { recursive: true });
  await writeFile(targetPath, content, 'utf8');
}

async function promoteStaticClientDir(distDir: string, quireDir: string): Promise<void> {
  const clientDir = path.join(distDir, 'client');
  if (!existsSync(clientDir)) {
    throw new QuireConfigError(
      'QUIRE-BUILD-001',
      `Expected client build output at ${path.basename(distDir)}/client after Vite build.`,
    );
  }
  const stageDir = path.join(quireDir, 'dist-client-stage');
  await rm(stageDir, { recursive: true, force: true });
  await mkdir(quireDir, { recursive: true });
  await rename(clientDir, stageDir);
  await rm(distDir, { recursive: true, force: true });
  await rename(stageDir, distDir);
}

/**
 * Runs the full Quire build pipeline: fail-closed checks, content/sidebar scan,
 * MDX-to-Markdown lowering, hidden TanStack Start shell generation, Vite build,
 * pure-static `dist/` promotion, AI/SEO/header artifacts, Pagefind, and `afterBuild`.
 */
export async function runQuireBuild(options?: QuireBuildOptions): Promise<void> {
  const rootDir = path.resolve(options?.rootDir ?? process.cwd());
  const project = await loadQuireProject(
    rootDir,
    options?.base !== undefined ? { base: options.base } : undefined,
  );
  const { config, configModulePath, hasCustomHome } = project;

  failOnErrors(await assertStaticServerBoundary(config), 'Static/server boundary check');

  const scanned = await scanDocs(config);
  failOnErrors(scanned.diagnostics, 'Docs scan');

  const sidebars = resolveSidebarsByLocale(scanned.docs, config);
  const defaultLocale = config.i18n?.defaultLocale ?? 'en';
  const defaultSidebar = sidebars[defaultLocale] ?? [];

  const aiOutputs = buildAiOutputs(scanned.docs, defaultSidebar, config, config.data);
  failOnErrors(aiOutputs.diagnostics, 'AI artifact lowering');

  const pages = await discoverCustomPages(config);
  const distDir = path.join(config.rootDir, 'dist');
  await rm(distDir, { recursive: true, force: true });

  const markdownMirrors: Record<string, string> = {};
  for (const [artifactPath, content] of aiOutputs.files.entries()) {
    if (artifactPath.endsWith('.md')) {
      markdownMirrors[artifactPath] = content;
    }
  }

  const shell = await generateQuireShell(config, {
    docs: scanned.docs,
    sidebars,
    pages,
    aiRuntime: {
      mcpIndex: aiOutputs.mcpIndex,
      markdownMirrors,
    },
    hasCustomHome,
    outDir: 'dist',
    ...(configModulePath !== undefined ? { configModulePath } : {}),
  });

  const builder = await createBuilder({
    configFile: shell.viteConfigPath,
    root: config.rootDir,
  });
  await builder.buildApp();

  const staticOutDir =
    config.output === 'static'
      ? distDir
      : path.resolve(config.rootDir, config.adapter?.staticOutDir ?? path.join('dist', 'client'));
  if (config.output === 'static') {
    await promoteStaticClientDir(distDir, shell.quireDir);
  }

  for (const [artifactPath, content] of aiOutputs.files.entries()) {
    await writeStaticFile(staticOutDir, artifactPath, content);
  }

  const canonicalRoutes = buildCanonicalRoutes(scanned.docs, pages, config);
  if (config.seo.sitemap) {
    await writeStaticFile(staticOutDir, 'sitemap.xml', buildSitemapXml(canonicalRoutes, config));
  }
  if (config.seo.robots) {
    await writeStaticFile(staticOutDir, 'robots.txt', buildRobotsTxt(config));
  }
  if (config.server.securityHeaders) {
    await writeStaticFile(staticOutDir, '_headers', buildStaticHeadersFile(config));
  }

  if (config.search.provider === 'pagefind') {
    await buildPagefindIndex(staticOutDir);
  }

  for (const hook of config.afterBuildHooks) {
    await hook({
      rootDir: config.rootDir,
      outDir: staticOutDir,
      config,
    });
  }
}
