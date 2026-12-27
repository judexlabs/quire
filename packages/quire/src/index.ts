export { defineConfig } from '@judexlabs/quire-core';
export {
  generateEntryCss,
  resolveThemePackagePaths,
  type GenerateEntryCssOptions,
  type ThemePackagePaths,
} from './entry-css.ts';
export {
  generateQuireShell,
  type GenerateQuireShellResult,
  type PrerenderPageSpec,
  type ShellScanInput,
} from './shell-gen.ts';
export type { ShellApiSpec, ShellPageSpec } from './shell-discovery.ts';
export {
  VIRTUAL_MODULE_IDS,
  buildVirtualModuleCode,
  resolveVirtualModuleId,
  type VirtualModuleState,
} from './virtual-modules.ts';
export { createQuireVitePlugin } from './vite-plugin.ts';
export { createQuireDepResolverPlugin, createQuireViteRuntime } from './vite-runtime.ts';
export {
  dispatchApiRequest,
  matchApiRoute,
  type ExecutionContextLike,
  type QuireApiHandler,
  type QuireApiRouteEntry,
  type QuireApiRouteModule,
} from './server/api-bridge.ts';
export {
  createMarkdownResponse,
  prefersMarkdown,
  resolveMarkdownMirror,
  type ResolvedMarkdownMirror,
} from './server/markdown-negotiation.ts';
export { createMcpHandler, type McpHandlerOptions } from './server/mcp-handler.ts';
export {
  applySecurityHeaders,
  matchRedirect,
  withSecurityHeaders,
  type MatchedRedirect,
  type MatchRedirectOptions,
} from './server/redirects.ts';
export {
  createQuireServerHandler,
  type QuireServerConfig,
  type QuireServerHandler,
  type QuireServerOptions,
} from './server/runtime.ts';
