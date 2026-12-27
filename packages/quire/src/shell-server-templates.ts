import path from 'node:path';
import type { ResolvedQuireConfig } from '@judexlabs/quire-core';
import type { ShellApiSpec } from './shell-discovery.ts';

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

export function renderApiRouteWrapperFile(options: {
  readonly routeFilePath: string;
  readonly fileRouteId: string;
  readonly api: ShellApiSpec;
}): string {
  const importPath = toRelativeImport(options.routeFilePath, options.api.filePath);
  return [
    "import { createFileRoute } from '@tanstack/react-router';",
    `import * as ApiModule from ${JSON.stringify(importPath)};`,
    '',
    "const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;",
    'const handlers: Record<string, (ctx: { request: Request; params: Record<string, string> }) => Promise<Response> | Response> = {};',
    'for (const method of METHODS) {',
    '  const fn = (ApiModule as Record<string, unknown>)[method];',
    "  if (typeof fn === 'function') {",
    '    handlers[method] = ({ request, params }) => fn(request, { params, url: new URL(request.url), data: {} });',
    '  }',
    '}',
    '',
    `export const Route = createFileRoute(${toSingleQuoted(options.fileRouteId)})({`,
    '  server: { handlers },',
    '});',
    '',
  ].join('\n');
}

export function renderServerEntryFile(options: {
  readonly serverFilePath: string;
  readonly config: ResolvedQuireConfig;
  readonly apiRoutes: readonly ShellApiSpec[];
  readonly routeToMirrorPath: Readonly<Record<string, string>>;
  readonly workerEntry?: string;
}): string {
  const imports = options.apiRoutes.map(
    (api, index) =>
      `import * as apiMod${index} from ${JSON.stringify(toRelativeImport(options.serverFilePath, api.filePath))};`,
  );
  const routeEntries = options.apiRoutes.map(
    (api, index) => `  { path: ${JSON.stringify(api.routePath)}, handlers: apiMod${index} },`,
  );
  const serverConfig = {
    site: {
      base: options.config.site.base,
      trailingSlash: options.config.site.trailingSlash,
    },
    server: {
      markdownNegotiation: options.config.server.markdownNegotiation,
      mcp: options.config.server.mcp,
      securityHeaders: options.config.server.securityHeaders,
      redirects: options.config.server.redirects,
    },
    data: options.config.data,
  };
  const workerImportLine =
    options.workerEntry !== undefined
      ? `import { createWorkerFallback } from ${JSON.stringify(
          path.isAbsolute(options.workerEntry)
            ? toRelativeImport(options.serverFilePath, options.workerEntry)
            : options.workerEntry,
        )};`
      : undefined;
  const fallbackLine =
    options.workerEntry !== undefined
      ? '  fallback: createWorkerFallback((request) => startServerEntry.fetch(request)),'
      : '  fallback: async (request) => startServerEntry.fetch(request),';

  return [
    "import { createQuireServerHandler } from '@judexlabs/quire/server';",
    "import startServerEntry from '@tanstack/react-start/server-entry';",
    ...(workerImportLine !== undefined ? [workerImportLine] : []),
    "import { markdownMirrors, mcpIndex } from './ai-runtime.js';",
    ...imports,
    '',
    `const serverConfig = ${JSON.stringify(serverConfig, null, 2)};`,
    `const routeToMirrorPath = ${JSON.stringify(options.routeToMirrorPath, null, 2)};`,
    'const apiRoutes = [',
    ...routeEntries,
    '];',
    '',
    'export default createQuireServerHandler({',
    '  config: serverConfig,',
    '  apiRoutes,',
    '  routeToMirrorPath,',
    '  markdownMirrors,',
    '  ...(mcpIndex !== null ? { mcpIndex } : {}),',
    fallbackLine,
    '});',
    '',
  ].join('\n');
}

export function renderViteConfigFile(options: {
  readonly config: ResolvedQuireConfig;
  readonly configModulePath?: string;
}): string {
  const routerBasepath = toRouterBasepath(options.config.site.base);
  const isServer = options.config.output === 'server';
  const hasConfigModule = options.configModulePath !== undefined;
  const serverOptionLine = isServer ? "      server: { entry: './server.ts' },\n" : '';

  if (!hasConfigModule) {
    return [
      "import { readFileSync } from 'node:fs';",
      "import { createQuireViteRuntime } from '@judexlabs/quire';",
      '',
      'const {',
      '  createQuireVitePlugin,',
      '  createQuireDepResolverPlugin,',
      '  createMdxOptions,',
      '  mdx,',
      '  tailwindcss,',
      '  tanstackStart,',
      '  viteReact,',
      '  defineConfig,',
      '  resolveAliases,',
      '} = createQuireViteRuntime();',
      '',
      "const statePath = new URL('./runtime-state.json', import.meta.url);",
      "const state = JSON.parse(readFileSync(statePath, 'utf8'));",
      '',
      'export default defineConfig(() => {',
      '  return {',
      '    root: state.config.rootDir,',
      `    base: ${toSingleQuoted(options.config.site.base)},`,
      '    resolve: { alias: resolveAliases },',
      '    plugins: [',
      '      createQuireDepResolverPlugin(),',
      '      createQuireVitePlugin(state.config, state.runtime),',
      "      { ...mdx(createMdxOptions(state.config)), enforce: 'pre' },",
      '      tanstackStart({',
      "        srcDirectory: '.quire',",
      '        router: {',
      "          routesDirectory: 'routes',",
      "          generatedRouteTree: 'routeTree.gen.ts',",
      `          basepath: ${toSingleQuoted(routerBasepath)},`,
      '        },',
      serverOptionLine + '        prerender: {',
      '          enabled: true,',
      '          crawlLinks: false,',
      '          failOnError: true,',
      '          autoStaticPathsDiscovery: false,',
      '        },',
      '        pages: state.prerenderPages,',
      '      }),',
      '      viteReact(),',
      '      tailwindcss(),',
      '    ],',
      '  };',
      '});',
      '',
    ].join('\n');
  }

  const adapterPluginLines = isServer
    ? [
        '  const adapterPlugins =',
        "    resolvedConfig.adapter && typeof resolvedConfig.adapter.vitePlugins === 'function'",
        '      ? await resolvedConfig.adapter.vitePlugins()',
        '      : [];',
      ]
    : [];
  const adapterSpreadLine = isServer ? '      ...adapterPlugins,\n' : '';

  return [
    "import { readFileSync } from 'node:fs';",
    "import { pathToFileURL } from 'node:url';",
    "import { createQuireViteRuntime } from '@judexlabs/quire';",
    '',
    'const {',
    '  createQuireVitePlugin,',
    '  createQuireDepResolverPlugin,',
    '  createMdxOptions,',
    '  resolveQuireConfig,',
    '  mdx,',
    '  tailwindcss,',
    '  tanstackStart,',
    '  viteReact,',
    '  defineConfig,',
    '  mergeConfig,',
    '  resolveAliases,',
    '} = createQuireViteRuntime();',
    '',
    "const statePath = new URL('./runtime-state.json', import.meta.url);",
    "const state = JSON.parse(readFileSync(statePath, 'utf8'));",
    '',
    'function stripPluginData(plugin) {',
    "  if (!plugin || typeof plugin !== 'object') return plugin;",
    '  const { data: _pluginData, config: pluginConfig, ...rest } = plugin;',
    "  if (typeof pluginConfig === 'function') {",
    '    return {',
    '      ...rest,',
    '      config: async (patch) => {',
    '        const next = await pluginConfig(patch);',
    "        if (!next || typeof next !== 'object') return next;",
    '        const { data: _patchData, ...nextRest } = next;',
    '        return nextRest;',
    '      },',
    '    };',
    '  }',
    "  if (pluginConfig && typeof pluginConfig === 'object') {",
    '    const { data: _patchData, ...patchRest } = pluginConfig;',
    '    return { ...rest, config: patchRest };',
    '  }',
    '  return rest;',
    '}',
    '',
    'async function loadResolvedConfig() {',
    `  const configUrl = pathToFileURL(${JSON.stringify(options.configModulePath)});`,
    "  if (state.configRevision !== undefined) configUrl.searchParams.set('quire', String(state.configRevision));",
    '  const loaded = await import(configUrl.href);',
    '  const rawConfig = loaded.default ?? loaded.config;',
    '  const configForVite =',
    "    rawConfig && typeof rawConfig === 'object'",
    '      ? {',
    '          ...rawConfig,',
    '          data: state.runtime.data,',
    '          ...(Array.isArray(rawConfig.plugins)',
    '            ? { plugins: rawConfig.plugins.map(stripPluginData) }',
    '            : {}),',
    '        }',
    '      : rawConfig;',
    '  const resolved = await resolveQuireConfig(configForVite, state.config.rootDir, {',
    '    hasCustomHome: Boolean(state.hasCustomHome),',
    '  });',
    '  return {',
    '    ...resolved,',
    '    site: {',
    '      ...resolved.site,',
    '      base: state.config.site.base,',
    '    },',
    '    data: state.runtime.data,',
    '  };',
    '}',
    '',
    'export default defineConfig(async () => {',
    '  const resolvedConfig = await loadResolvedConfig();',
    ...adapterPluginLines,
    '  const baseConfig = {',
    '    root: resolvedConfig.rootDir,',
    `    base: ${toSingleQuoted(options.config.site.base)},`,
    '    resolve: { alias: resolveAliases },',
    '    plugins: [',
    '      createQuireDepResolverPlugin(),',
    '      createQuireVitePlugin(resolvedConfig, state.runtime),',
    "      { ...mdx(createMdxOptions(resolvedConfig)), enforce: 'pre' },",
    '      tanstackStart({',
    "        srcDirectory: '.quire',",
    '        router: {',
    "          routesDirectory: 'routes',",
    "          generatedRouteTree: 'routeTree.gen.ts',",
    `          basepath: ${toSingleQuoted(routerBasepath)},`,
    '        },',
    serverOptionLine + '        prerender: {',
    '          enabled: true,',
    '          crawlLinks: false,',
    '          failOnError: true,',
    '          autoStaticPathsDiscovery: false,',
    '        },',
    '        pages: state.prerenderPages,',
    '      }),',
    '      viteReact(),',
    '      tailwindcss(),',
    '      ...resolvedConfig.vitePlugins,',
    adapterSpreadLine + '    ],',
    '  };',
    '  return mergeConfig(baseConfig, resolvedConfig.vite ?? {});',
    '});',
    '',
  ].join('\n');
}
