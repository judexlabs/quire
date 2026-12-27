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

  return [
    "import { createQuireServerHandler } from '@judexlabs/quire';",
    "import startServerEntry from '@tanstack/react-start/server-entry';",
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
    '  fallback: async (request) => startServerEntry.fetch(request),',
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
  const adapterImportBlock =
    isServer && options.configModulePath !== undefined
      ? [
          "import { pathToFileURL } from 'node:url';",
          '',
          'async function loadAdapterPlugins() {',
          `  const loaded = await import(pathToFileURL(${JSON.stringify(options.configModulePath)}).href);`,
          '  const adapter = loaded.default?.adapter;',
          "  if (adapter && typeof adapter.vitePlugins === 'function') {",
          '    return await adapter.vitePlugins();',
          '  }',
          '  return [];',
          '}',
          '',
        ].join('\n')
      : '';
  const serverOptionLine = isServer ? "      server: { entry: './server.ts' },\n" : '';
  const adapterSpread =
    isServer && options.configModulePath !== undefined
      ? '    ...(await loadAdapterPlugins()),\n'
      : '';
  const configSignature =
    isServer && options.configModulePath !== undefined ? 'async () => {' : '() => {';

  return [
    "import { readFileSync } from 'node:fs';",
    "import { createQuireVitePlugin } from '@judexlabs/quire';",
    "import { createMdxOptions } from '@judexlabs/quire-core';",
    "import mdx from '@mdx-js/rollup';",
    "import tailwindcss from '@tailwindcss/vite';",
    "import { tanstackStart } from '@tanstack/react-start/plugin/vite';",
    "import viteReact from '@vitejs/plugin-react';",
    "import { defineConfig } from 'vite';",
    adapterImportBlock,
    "const statePath = new URL('./runtime-state.json', import.meta.url);",
    "const state = JSON.parse(readFileSync(statePath, 'utf8'));",
    '',
    `export default defineConfig(${configSignature}`,
    '  return {',
    '    root: state.config.rootDir,',
    `    base: ${toSingleQuoted(options.config.site.base)},`,
    '    plugins: [',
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
    adapterSpread + '    ],',
    '  };',
    '});',
    '',
  ].join('\n');
}
