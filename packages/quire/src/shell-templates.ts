import path from 'node:path';
import type { ResolvedQuireConfig } from '@judexlabs/quire-core';
import type { ShellPageSpec } from './shell-discovery.ts';

function toSingleQuoted(value: string): string {
  return `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
}

function toRelativeImport(fromFile: string, targetFile: string): string {
  const rel = path.relative(path.dirname(fromFile), targetFile).split(path.sep).join('/');
  if (rel.startsWith('./') || rel.startsWith('../')) {
    return rel;
  }
  return `./${rel}`;
}

function toRouterBasepath(siteBase: string): string {
  const trimmed = siteBase.trim();
  if (trimmed === '' || trimmed === '/') {
    return '/';
  }
  return `/${trimmed.replace(/^\/+|\/+$/g, '')}`;
}

export function renderRouterFile(config: ResolvedQuireConfig): string {
  const routerBasepath = toRouterBasepath(config.site.base);
  return [
    "import { NotFoundView } from '@judexlabs/quire-theme';",
    "import { createRouter } from '@tanstack/react-router';",
    "import { routeTree } from './routeTree.gen';",
    '',
    'export function getRouter() {',
    '  return createRouter({',
    '    routeTree,',
    `    basepath: ${toSingleQuoted(routerBasepath)},`,
    '    scrollRestoration: true,',
    '    defaultNotFoundComponent: NotFoundView,',
    '  });',
    '}',
    '',
  ].join('\n');
}

export function renderRootRouteFile(config: ResolvedQuireConfig): string {
  const serializedSiteBase = toSingleQuoted(config.site.base);
  const serializedColorMode = toSingleQuoted(config.theme.defaultColorMode);
  const customHead = JSON.stringify(config.site.head);

  return [
    "import { createThemeInitScript, QuireContextProvider, QuireNavigationProvider, QuireThemeProvider, SiteShell, stripBasePrefix, type QuireLinkProps } from '@judexlabs/quire-theme';",
    "import { createRootRoute, HeadContent, Link, Outlet, Scripts, useMatches, useRouter, useRouterState } from '@tanstack/react-router';",
    "import { config } from 'virtual:quire/config';",
    "import { data } from 'virtual:quire/data';",
    "import { themeSlots } from 'virtual:quire/theme';",
    "import entryCss from '../entry.css?url';",
    '',
    `const SITE_BASE = ${serializedSiteBase};`,
    `const DEFAULT_COLOR_MODE = ${serializedColorMode};`,
    `const CONFIG_HEAD_TAGS = ${customHead};`,
    '',
    'function resolveLocaleCode(pathname: string): string {',
    "  if (!config.i18n) return 'en';",
    '  const unbased = stripBasePrefix(pathname, SITE_BASE);',
    '  for (const code of Object.keys(config.i18n.locales)) {',
    '    if (code === config.i18n.defaultLocale) continue;',
    '    if (unbased === `/${code}` || unbased.startsWith(`/${code}/`)) return code;',
    '  }',
    '  return config.i18n.defaultLocale;',
    '}',
    '',
    'function parseRouterTarget(href: string): {',
    '  to: string;',
    '  search?: Record<string, string | string[]>;',
    '  hash?: string;',
    '} {',
    '  const stripped = stripBasePrefix(href, SITE_BASE);',
    "  const parsed = new URL(stripped, 'http://quire.invalid');",
    '  const search: Record<string, string | string[]> = {};',
    '  for (const [key, value] of parsed.searchParams.entries()) {',
    '    const existing = search[key];',
    '    if (existing === undefined) {',
    '      search[key] = value;',
    '    } else if (Array.isArray(existing)) {',
    '      existing.push(value);',
    '    } else {',
    '      search[key] = [existing, value];',
    '    }',
    '  }',
    '  const hasSearch = Object.keys(search).length > 0;',
    '  const hash = parsed.hash.length > 1 ? parsed.hash.slice(1) : undefined;',
    '  return {',
    '    to: parsed.pathname,',
    '    ...(hasSearch ? { search } : {}),',
    '    ...(hash !== undefined ? { hash } : {}),',
    '  };',
    '}',
    '',
    'function QuireRouterLink({ href, children, ...rest }: QuireLinkProps) {',
    '  const target = parseRouterTarget(href);',
    '  return (',
    '    <Link {...target} {...rest}>',
    '      {children}',
    '    </Link>',
    '  );',
    '}',
    '',
    'function mapConfiguredHead() {',
    '  const meta: Record<string, string | boolean>[] = [];',
    '  const links: Record<string, string | boolean>[] = [];',
    '  const scripts: Record<string, string | boolean>[] = [];',
    '  for (const tag of CONFIG_HEAD_TAGS) {',
    "    if (tag.tag === 'meta' && tag.attrs) meta.push(tag.attrs);",
    "    else if (tag.tag === 'link' && tag.attrs) links.push(tag.attrs);",
    "    else if (tag.tag === 'script') scripts.push({ ...(tag.attrs ?? {}), ...(tag.children ? { children: tag.children } : {}) });",
    '  }',
    '  return { meta, links, scripts };',
    '}',
    '',
    'function RootDocument() {',
    '  const router = useRouter();',
    '  const pathname = useRouterState({ select: (state) => state.location.pathname });',
    '  const matches = useMatches();',
    '  const localeCode = resolveLocaleCode(pathname);',
    '  const activeLocale = config.i18n?.locales[localeCode];',
    "  const isBare = matches.some((match) => (match.staticData as Record<string, unknown> | undefined)?.quireLayout === 'bare');",
    '',
    '  return (',
    "    <html lang={activeLocale?.lang ?? localeCode} dir={activeLocale?.direction ?? 'ltr'} suppressHydrationWarning>",
    '      <head>',
    '        <HeadContent />',
    '      </head>',
    '      <body>',
    '        <QuireNavigationProvider',
    '          base={SITE_BASE}',
    '          pathname={pathname}',
    '          Link={QuireRouterLink}',
    '          navigate={(href) => { void router.navigate(parseRouterTarget(href)); }}',
    '        >',
    '          <QuireContextProvider config={config} locale={localeCode} data={data}>',
    '            <QuireThemeProvider slots={themeSlots} defaultColorMode={DEFAULT_COLOR_MODE}>',
    '              {isBare ? <Outlet /> : <SiteShell><Outlet /></SiteShell>}',
    '            </QuireThemeProvider>',
    '          </QuireContextProvider>',
    '        </QuireNavigationProvider>',
    '        <Scripts />',
    '      </body>',
    '    </html>',
    '  );',
    '}',
    '',
    'export const Route = createRootRoute({',
    '  head: () => {',
    '    const extra = mapConfiguredHead();',
    '    return {',
    '      meta: [',
    "        { charSet: 'utf-8' },",
    "        { name: 'viewport', content: 'width=device-width, initial-scale=1' },",
    '        { title: config.site.title },',
    "        ...(config.site.description ? [{ name: 'description', content: config.site.description }] : []),",
    '        ...extra.meta,',
    '      ],',
    '      links: [',
    "        { rel: 'stylesheet', href: entryCss },",
    '        ...extra.links,',
    '      ],',
    '      scripts: [',
    '        { children: createThemeInitScript({ defaultColorMode: DEFAULT_COLOR_MODE }) },',
    '        ...extra.scripts,',
    '      ],',
    '    };',
    '  },',
    '  component: RootDocument,',
    '});',
    '',
  ].join('\n');
}

export function renderDocRouteFile(options: {
  readonly fileRouteId: string;
  readonly isSplat: boolean;
  readonly fixedRoutePath?: string;
  readonly splatPrefix?: string;
}): string {
  const resolveExpr = options.isSplat
    ? `(() => { const splat = (params._splat ?? '').replace(/^\\/+|\\/+$/g, ''); const prefix = ${JSON.stringify(options.splatPrefix ?? '/')}; return splat.length === 0 ? prefix : prefix === '/' ? \`/\${splat}\` : \`\${prefix}/\${splat}\`; })()`
    : JSON.stringify(options.fixedRoutePath ?? '/');

  return [
    "import { DocsArticlePage, NotFoundView } from '@judexlabs/quire-theme';",
    "import { createFileRoute } from '@tanstack/react-router';",
    "import { use } from 'react';",
    "import { config } from 'virtual:quire/config';",
    "import { getCachedDocModule, getDocEntry, getSidebar, loadDocModule } from 'virtual:quire/docs-manifest';",
    "import { mdxComponents } from 'virtual:quire/mdx-components';",
    '',
    'function resolveRoutePath(params: Record<string, string | undefined>): string {',
    `  return ${resolveExpr};`,
    '}',
    '',
    'function DocRouteComponent() {',
    '  const loaderData = Route.useLoaderData();',
    '  if (!loaderData.entry) {',
    '    return <NotFoundView />;',
    '  }',
    '  const entry = loaderData.entry;',
    '  const cached = getCachedDocModule(entry.routePath);',
    '  const mod = cached ?? use(loadDocModule(entry.routePath));',
    '  if (!mod?.default) {',
    '    return <NotFoundView />;',
    '  }',
    '  const Content = mod.default;',
    '  const toc = mod.toc ?? loaderData.toc ?? [];',
    '  return (',
    '    <DocsArticlePage',
    '      title={entry.title}',
    '      description={entry.description}',
    '      sidebar={getSidebar(entry.locale)}',
    '      toc={toc}',
    '      breadcrumbs={entry.breadcrumbs}',
    '      prev={entry.prev}',
    '      next={entry.next}',
    "      articleMetaProps={{ 'data-pagefind-filter': `lang:${entry.locale}` }}",
    '    >',
    '      <Content components={mdxComponents} />',
    '    </DocsArticlePage>',
    '  );',
    '}',
    '',
    `export const Route = createFileRoute(${toSingleQuoted(options.fileRouteId)})({`,
    '  loader: async ({ params }) => {',
    '    const routePath = resolveRoutePath(params as Record<string, string | undefined>);',
    '    const entry = getDocEntry(routePath) ?? null;',
    '    if (!entry) {',
    '      return { entry: null, toc: [] };',
    '    }',
    '    const mod = await loadDocModule(entry.routePath);',
    '    return { entry, toc: mod?.toc ?? [] };',
    '  },',
    '  head: ({ loaderData }) => {',
    '    const entry = loaderData?.entry;',
    '    if (!entry) {',
    '      return { meta: [{ title: `Not Found | ${config.site.title}` }] };',
    '    }',
    '    return {',
    '      meta: [',
    '        { title: `${entry.title} | ${config.site.title}` },',
    "        { name: 'description', content: entry.description },",
    '      ],',
    '    };',
    '  },',
    '  component: DocRouteComponent,',
    '});',
    '',
  ].join('\n');
}

export function renderCustomPageRouteFile(options: {
  readonly routeFilePath: string;
  readonly fileRouteId: string;
  readonly page: ShellPageSpec;
}): string {
  const importPath = toRelativeImport(options.routeFilePath, options.page.filePath);
  const meta = options.page.meta;
  const staticDataLine = meta?.layout === 'bare' ? "  staticData: { quireLayout: 'bare' },\n" : '';
  const headEntries: string[] = [];
  if (meta?.title !== undefined) {
    headEntries.push(`{ title: ${JSON.stringify(meta.title)} }`);
  }
  if (meta?.description !== undefined) {
    headEntries.push(`{ name: 'description', content: ${JSON.stringify(meta.description)} }`);
  }
  if (meta?.noindex === true) {
    headEntries.push("{ name: 'robots', content: 'noindex, nofollow' }");
  }
  const headLine =
    headEntries.length > 0 ? `  head: () => ({ meta: [${headEntries.join(', ')}] }),\n` : '';

  return [
    "import { createFileRoute } from '@tanstack/react-router';",
    `import * as PageModule from ${JSON.stringify(importPath)};`,
    '',
    'const PageComponent = PageModule.default;',
    '',
    `export const Route = createFileRoute(${toSingleQuoted(options.fileRouteId)})({`,
    staticDataLine + headLine + '  component: PageComponent,',
    '});',
    '',
  ].join('\n');
}
