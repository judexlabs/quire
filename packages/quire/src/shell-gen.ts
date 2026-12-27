import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  QuireConfigError,
  toLocalizedPath,
  type DocRecord,
  type McpDocsIndex,
  type ResolvedQuireConfig,
  type SidebarGroup,
} from '@judexlabs/quire-core';
import { generateEntryCss } from './entry-css.ts';
import {
  discoverApiRoutes,
  discoverCustomPages,
  discoverMdxComponentModules,
  discoverThemeSlotModules,
  type ShellApiSpec,
  type ShellPageSpec,
} from './shell-discovery.ts';
import {
  renderApiRouteWrapperFile,
  renderServerEntryFile,
  renderViteConfigFile,
} from './shell-server-templates.ts';
import {
  renderCustomPageRouteFile,
  renderDocRouteFile,
  renderRootRouteFile,
  renderRouterFile,
} from './shell-templates.ts';

export interface ShellAiRuntime {
  readonly mcpIndex: McpDocsIndex;
  readonly markdownMirrors: Readonly<Record<string, string>>;
}

export interface ShellScanInput {
  readonly docs: readonly DocRecord[];
  readonly sidebars: Readonly<Record<string, readonly SidebarGroup[]>>;
  readonly pages?: readonly ShellPageSpec[];
  readonly apiRoutes?: readonly ShellApiSpec[];
  readonly aiRuntime?: ShellAiRuntime;
  readonly hasCustomHome?: boolean;
  readonly outDir?: string;
  readonly configModulePath?: string;
}

export interface PrerenderPageSpec {
  readonly path: string;
  readonly prerender?: {
    readonly enabled?: boolean;
    readonly crawlLinks?: boolean;
    readonly outputPath?: string;
  };
}

export interface GenerateQuireShellResult {
  readonly quireDir: string;
  readonly viteConfigPath: string;
  readonly prerenderPages: readonly PrerenderPageSpec[];
}

function normalizeRoutePath(routePath: string): string {
  const leading = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return leading.length > 1 ? leading.replace(/\/+$/, '') || '/' : leading;
}

function toRouteFileRelativePath(routePath: string, isIndexDir: boolean): string {
  const clean = normalizeRoutePath(routePath);
  if (clean === '/') {
    return 'index.tsx';
  }
  const trimmed = clean.slice(1);
  return isIndexDir ? path.join(trimmed, 'index.tsx') : `${trimmed}.tsx`;
}

function toFileRouteId(routePath: string, isIndexDir: boolean): string {
  const clean = normalizeRoutePath(routePath);
  if (clean === '/') {
    return '/';
  }
  return isIndexDir ? `${clean}/` : clean;
}

function expandDynamicPath(routePath: string, params: Readonly<Record<string, string>>): string {
  const segments = normalizeRoutePath(routePath)
    .split('/')
    .filter((segment) => segment.length > 0);
  const expanded = segments.map((segment) => {
    if (segment === '$') {
      return params['_splat'] ?? '';
    }
    if (segment.startsWith('$')) {
      return params[segment.slice(1)] ?? segment;
    }
    return segment;
  });
  const joined = expanded.filter((segment) => segment.length > 0).join('/');
  return joined.length === 0 ? '/' : `/${joined}`;
}

function formatPrerenderPath(routePath: string, config: ResolvedQuireConfig): string {
  const clean = normalizeRoutePath(routePath);
  if (clean === '/404') {
    return '/404';
  }
  if (config.site.trailingSlash === 'always' && clean !== '/') {
    return `${clean}/`;
  }
  return clean;
}

function getAllLocales(config: ResolvedQuireConfig): readonly string[] {
  return config.i18n ? Object.keys(config.i18n.locales) : ['en'];
}

function computeDocsRootPath(config: ResolvedQuireConfig, locale: string): string {
  const basePath = config.docs.basePath === '/' ? '/' : config.docs.basePath;
  return normalizeRoutePath(toLocalizedPath(basePath, locale, config));
}

async function writeTextFile(filePath: string, content: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, content, 'utf8');
}

function hasChildRoutes(targetRoutePath: string, allRoutes: readonly string[]): boolean {
  if (targetRoutePath === '/') {
    return false;
  }
  const prefix = `${targetRoutePath}/`;
  return allRoutes.some(
    (candidate) => candidate !== targetRoutePath && candidate.startsWith(prefix),
  );
}

function serializeRuntimeConfig(config: ResolvedQuireConfig): Record<string, unknown> {
  return {
    rootDir: config.rootDir,
    site: config.site,
    output: config.output,
    ...(config.i18n !== undefined ? { i18n: config.i18n } : {}),
    docs: {
      dir: config.docs.dir,
      basePath: config.docs.basePath,
      sidebar: config.docs.sidebar,
      ...(config.docs.editLink !== undefined ? { editLink: config.docs.editLink } : {}),
    },
    pages: config.pages,
    mdx: {
      remarkPlugins: [],
      rehypePlugins: [],
      shikiLanguages: config.mdx.shikiLanguages,
      ...(config.mdx.components !== undefined ? { components: config.mdx.components } : {}),
      componentModules: config.mdx.componentModules,
      markdownRenderers: {},
    },
    theme: {
      ...(config.theme.css !== undefined ? { css: config.theme.css } : {}),
      fonts: config.theme.fonts,
      nav: config.theme.nav,
      footer: config.theme.footer,
      ...(config.theme.slots !== undefined ? { slots: config.theme.slots } : {}),
      slotModules: config.theme.slotModules,
      slotOptions: config.theme.slotOptions,
      ...(config.theme.components !== undefined ? { components: config.theme.components } : {}),
      defaultColorMode: config.theme.defaultColorMode,
    },
    ai: {
      llmsTxt: config.ai.llmsTxt,
      llmsFullTxt: config.ai.llmsFullTxt,
      markdownMirrors: config.ai.markdownMirrors,
      perLocaleLlms: config.ai.perLocaleLlms,
      ...(config.ai.summary !== undefined ? { summary: config.ai.summary } : {}),
      portalLinks: config.ai.portalLinks,
    },
    search: config.search,
    seo: config.seo,
    server: config.server,
    data: config.data,
    plugins: [],
    tailwindSources: config.tailwindSources,
    vitePlugins: [],
    vite: {},
    afterBuildHooks: [],
    checkHooks: [],
  };
}

let configRevisionCounter = 0;

async function computeConfigRevision(configModulePath: string | undefined): Promise<string> {
  configRevisionCounter += 1;
  if (configModulePath !== undefined) {
    try {
      const info = await stat(configModulePath);
      return `${info.mtimeMs}-${configRevisionCounter}`;
    } catch {
      return `missing-${configRevisionCounter}`;
    }
  }
  return `inline-${configRevisionCounter}`;
}

/**
 * Generates the hidden `.quire/` TanStack Start shell, Tailwind v4 `entry.css`,
 * virtual-module runtime state, routes, optional L2 API/server entry, and
 * disk-backed `.quire/vite.config.mjs`.
 */
export async function generateQuireShell(
  config: ResolvedQuireConfig,
  scan: ShellScanInput,
): Promise<GenerateQuireShellResult> {
  const quireDir = path.join(config.rootDir, '.quire');
  const routesDir = path.join(quireDir, 'routes');
  await rm(routesDir, { recursive: true, force: true });
  await mkdir(routesDir, { recursive: true });

  const pages = scan.pages ?? (await discoverCustomPages(config));
  if (config.output === 'static') {
    for (const page of pages) {
      if (page.isDynamic && (page.staticParams === undefined || page.staticParams.length === 0)) {
        const relFile = path.relative(config.rootDir, page.filePath).split(path.sep).join('/');
        throw new QuireConfigError(
          'QUIRE-BUILD-001',
          `Dynamic custom page "${relFile}" (${page.routePath}) cannot be prerendered without staticParams; dynamic src/pages/[param].tsx / getStaticPaths() prerendering is deferred to v0.2+.`,
          'Replace the dynamic page with static pages or provide explicit staticParams.',
        );
      }
    }
  }
  const apiRoutes =
    config.output === 'server' ? (scan.apiRoutes ?? (await discoverApiRoutes(config))) : [];
  const themeSlotModules = discoverThemeSlotModules(config);
  const mdxComponentModules = discoverMdxComponentModules(config);
  const locales = getAllLocales(config);

  const entryCss = generateEntryCss(config, { quireDir, outDir: scan.outDir ?? 'dist' });
  await writeTextFile(path.join(quireDir, 'entry.css'), entryCss);
  await writeTextFile(path.join(quireDir, 'router.tsx'), renderRouterFile(config));
  await writeTextFile(path.join(routesDir, '__root.tsx'), renderRootRouteFile(config));
  await writeTextFile(
    path.join(routesDir, '404.tsx'),
    [
      "import { NotFoundView } from '@judexlabs/quire/theme';",
      "import { createFileRoute } from '@tanstack/react-router';",
      '',
      "export const Route = createFileRoute('/404')({",
      '  component: NotFoundView,',
      '});',
      '',
    ].join('\n'),
  );

  const prerenderMap = new Map<string, PrerenderPageSpec>();
  const addPrerender = (routePath: string, spec?: PrerenderPageSpec['prerender']): void => {
    const formatted = formatPrerenderPath(routePath, config);
    if (!prerenderMap.has(formatted)) {
      prerenderMap.set(
        formatted,
        spec ? { path: formatted, prerender: spec } : { path: formatted },
      );
    }
  };

  for (const locale of locales) {
    const docsRoot = computeDocsRootPath(config, locale);
    const isDirIndex = docsRoot !== '/';
    const indexFile = path.join(routesDir, toRouteFileRelativePath(docsRoot, isDirIndex));
    await writeTextFile(
      indexFile,
      renderDocRouteFile({
        fileRouteId: toFileRouteId(docsRoot, isDirIndex),
        isSplat: false,
        fixedRoutePath: docsRoot,
      }),
    );

    const splatRoute = docsRoot === '/' ? '/$' : `${docsRoot}/$`;
    const splatFile = path.join(routesDir, `${splatRoute.slice(1)}.tsx`);
    await writeTextFile(
      splatFile,
      renderDocRouteFile({
        fileRouteId: splatRoute,
        isSplat: true,
        splatPrefix: docsRoot,
      }),
    );
  }

  for (const doc of scan.docs) {
    addPrerender(doc.routePath);
  }

  const localizedPages = pages.flatMap((page) => {
    const targetLocales = (page.meta?.locales ?? locales).filter((locale) =>
      locales.includes(locale),
    );
    return targetLocales.map((locale) => ({
      page,
      locale,
      availableLocales: targetLocales,
      localized: normalizeRoutePath(toLocalizedPath(page.routePath, locale, config)),
    }));
  });
  const allLocalizedPagePaths = localizedPages.map((entry) => entry.localized);

  for (const { page, locale, availableLocales, localized } of localizedPages) {
    const isIndexDir =
      localized === '/' ||
      (config.i18n !== undefined && locales.some((loc) => localized === `/${loc}`)) ||
      page.isIndex === true ||
      hasChildRoutes(localized, allLocalizedPagePaths);
    const routeFilePath = path.join(routesDir, toRouteFileRelativePath(localized, isIndexDir));
    await writeTextFile(
      routeFilePath,
      renderCustomPageRouteFile({
        routeFilePath,
        fileRouteId: toFileRouteId(localized, isIndexDir),
        routePath: localized,
        locale,
        availableLocales,
        page,
      }),
    );

    if (page.meta?.noindex === true) {
      continue;
    }
    if (page.isDynamic) {
      for (const params of page.staticParams ?? []) {
        addPrerender(expandDynamicPath(localized, params));
      }
    } else {
      addPrerender(localized);
    }
  }

  addPrerender('/404', { outputPath: '/404.html' });

  const routeToMirrorPath: Record<string, string> = {};
  for (const doc of scan.docs) {
    routeToMirrorPath[normalizeRoutePath(doc.routePath)] = doc.markdownPath;
  }

  if (config.output === 'server') {
    const allApiPaths = apiRoutes.map((api) => normalizeRoutePath(api.routePath));
    for (const api of apiRoutes) {
      const normalized = normalizeRoutePath(api.routePath);
      const isDirIndex =
        normalized === '/' || api.isIndex === true || hasChildRoutes(normalized, allApiPaths);
      const routeRelPath =
        normalized === '/'
          ? 'index.ts'
          : isDirIndex
            ? `${normalized.slice(1)}/index.ts`
            : `${normalized.slice(1)}.ts`;
      const routeFilePath = path.join(routesDir, routeRelPath);
      await writeTextFile(
        routeFilePath,
        renderApiRouteWrapperFile({
          routeFilePath,
          fileRouteId: toFileRouteId(normalized, isDirIndex),
          api,
        }),
      );
    }
    const aiRuntimePath = path.join(quireDir, 'ai-runtime.js');
    await writeTextFile(
      aiRuntimePath,
      [
        `export const mcpIndex = ${JSON.stringify(scan.aiRuntime?.mcpIndex ?? null)};`,
        `export const markdownMirrors = ${JSON.stringify(scan.aiRuntime?.markdownMirrors ?? {})};`,
        '',
      ].join('\n'),
    );
    const serverFilePath = path.join(quireDir, 'server.ts');
    await writeTextFile(
      serverFilePath,
      renderServerEntryFile({
        serverFilePath,
        config,
        apiRoutes,
        routeToMirrorPath,
        ...(config.adapter?.workerEntry !== undefined
          ? { workerEntry: config.adapter.workerEntry }
          : {}),
      }),
    );
  } else {
    await rm(path.join(quireDir, 'ai-runtime.js'), { force: true });
    await rm(path.join(quireDir, 'server.ts'), { force: true });
  }

  const prerenderPages = [...prerenderMap.values()];
  const strippedDocs = scan.docs.map((doc) => ({
    ...doc,
    rawSource: '',
    body: '',
  }));

  const hasCustomHome =
    scan.hasCustomHome ?? pages.some((page) => normalizeRoutePath(page.routePath) === '/');
  const configRevision = await computeConfigRevision(scan.configModulePath);

  await writeTextFile(
    path.join(quireDir, 'runtime-state.json'),
    `${JSON.stringify(
      {
        config: serializeRuntimeConfig(config),
        configRevision,
        hasCustomHome,
        runtime: {
          docs: strippedDocs,
          sidebars: scan.sidebars,
          themeSlotModules,
          mdxComponentModules,
          data: config.data,
        },
        prerenderPages,
      },
      null,
      2,
    )}\n`,
  );

  const viteConfigPath = path.join(quireDir, 'vite.config.mjs');
  await writeTextFile(
    viteConfigPath,
    renderViteConfigFile({
      config,
      configModulePath: scan.configModulePath,
    }),
  );

  return {
    quireDir,
    viteConfigPath,
    prerenderPages,
  };
}
