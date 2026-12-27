import type { McpDocsIndex, RedirectRule } from '@judexlabs/quire-core';
import {
  dispatchApiRequest,
  type ExecutionContextLike,
  type QuireApiRouteEntry,
} from './api-bridge.ts';
import {
  createMarkdownResponse,
  prefersMarkdown,
  resolveMarkdownMirror,
} from './markdown-negotiation.ts';
import { createMcpHandler } from './mcp-handler.ts';
import { matchRedirect, withSecurityHeaders } from './redirects.ts';

export interface QuireServerConfig {
  readonly site: {
    readonly base: string;
    readonly trailingSlash: 'never' | 'always';
  };
  readonly server: {
    readonly markdownNegotiation: boolean;
    readonly mcp: {
      readonly enabled: boolean;
      readonly path: string;
    };
    readonly securityHeaders: boolean;
    readonly redirects: readonly RedirectRule[];
  };
  readonly data?: Readonly<Record<string, unknown>>;
}

export interface QuireServerOptions {
  readonly config: QuireServerConfig;
  readonly apiRoutes?: readonly QuireApiRouteEntry[];
  readonly markdownMirrors?: Readonly<Record<string, string>>;
  readonly routeToMirrorPath?: Readonly<Record<string, string>>;
  readonly mcpIndex?: McpDocsIndex;
  readonly loadMarkdownMirror?: (
    mirrorPath: string,
    request: Request,
    env?: unknown,
  ) => Promise<string | undefined>;
  readonly loadMcpIndex?: (request: Request, env?: unknown) => Promise<McpDocsIndex | undefined>;
  readonly fallback?: (
    request: Request,
    env?: unknown,
    ctx?: ExecutionContextLike,
  ) => Response | Promise<Response>;
}

export interface QuireServerHandler {
  fetch(request: Request, env?: unknown, ctx?: ExecutionContextLike): Promise<Response>;
}

function normalizePrefixedPath(pathname: string, base: string): string {
  const cleanBase = base.trim();
  const basePrefix =
    cleanBase === '' || cleanBase === '/' ? '' : `/${cleanBase.replace(/^\/+|\/+$/g, '')}`;
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const stripped = cleanPath.length > 1 ? cleanPath.replace(/\/+$/, '') || '/' : cleanPath;
  if (basePrefix.length === 0) {
    return stripped;
  }
  return stripped === '/' ? basePrefix : `${basePrefix}${stripped}`;
}

function stripBaseForLookup(pathname: string, base: string): string {
  const cleanBase = base.trim();
  const basePrefix =
    cleanBase === '' || cleanBase === '/' ? '' : `/${cleanBase.replace(/^\/+|\/+$/g, '')}`;
  const leading = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (basePrefix.length === 0) {
    return leading.length > 1 ? leading.replace(/\/+$/, '') || '/' : leading;
  }
  const unbased =
    leading === basePrefix || leading === `${basePrefix}/`
      ? '/'
      : leading.startsWith(`${basePrefix}/`)
        ? leading.slice(basePrefix.length)
        : leading;
  return unbased.length > 1 ? unbased.replace(/\/+$/, '') || '/' : unbased;
}

/**
 * Composes Quire's portable Web Fetch L2 server runtime: redirects, security headers,
 * read-only `/mcp`, `src/api/*` Web Fetch dispatch, and `Accept: text/markdown` negotiation.
 */
export function createQuireServerHandler(options: QuireServerOptions): QuireServerHandler {
  const { config } = options;
  const apiRoutes = options.apiRoutes ?? [];
  const markdownMirrors = options.markdownMirrors ?? {};
  const data = config.data ?? {};
  const useSecurityHeaders = config.server.securityHeaders;
  const staticMcpHandler = options.mcpIndex
    ? createMcpHandler(options.mcpIndex, { path: config.server.mcp.path })
    : undefined;
  const mcpRoutePath = normalizePrefixedPath(config.server.mcp.path, config.site.base);

  const finalize = (response: Response): Response =>
    useSecurityHeaders ? withSecurityHeaders(response) : response;

  return {
    async fetch(request: Request, env?: unknown, ctx?: ExecutionContextLike): Promise<Response> {
      const url = new URL(request.url);

      const redirect = matchRedirect(url, {
        base: config.site.base,
        trailingSlash: config.site.trailingSlash,
        redirects: config.server.redirects,
        mcpPath: config.server.mcp.enabled ? config.server.mcp.path : undefined,
      });
      if (redirect !== undefined) {
        return finalize(
          new Response(null, {
            status: redirect.status,
            headers: { location: redirect.location },
          }),
        );
      }

      const incomingNormalized =
        url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') || '/' : url.pathname;
      if (config.server.mcp.enabled && incomingNormalized === mcpRoutePath) {
        const handler =
          staticMcpHandler ??
          (options.loadMcpIndex
            ? await options
                .loadMcpIndex(request, env)
                .then((loaded) =>
                  loaded ? createMcpHandler(loaded, { path: config.server.mcp.path }) : undefined,
                )
            : undefined);
        if (handler !== undefined) {
          return finalize(await handler(request));
        }
        return finalize(
          new Response(JSON.stringify({ error: 'MCP index unavailable' }), {
            status: 503,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          }),
        );
      }

      if (apiRoutes.length > 0) {
        const apiResponse = await dispatchApiRequest(request, url, apiRoutes, {
          base: config.site.base,
          env,
          ctx,
          data,
        });
        if (apiResponse !== undefined) {
          return finalize(apiResponse);
        }
      }

      if (
        config.server.markdownNegotiation &&
        (request.method === 'GET' || request.method === 'HEAD') &&
        prefersMarkdown(request.headers.get('accept'))
      ) {
        const mirror = resolveMarkdownMirror(
          url.pathname,
          config.site.base,
          markdownMirrors,
          options.routeToMirrorPath,
        );
        if (mirror !== undefined) {
          return finalize(createMarkdownResponse(mirror.body, request.method));
        }
        if (options.loadMarkdownMirror !== undefined) {
          const routeKey = stripBaseForLookup(url.pathname, config.site.base);
          const mappedPath =
            options.routeToMirrorPath !== undefined &&
            Object.hasOwn(options.routeToMirrorPath, routeKey)
              ? options.routeToMirrorPath[routeKey]
              : undefined;
          const candidates =
            mappedPath !== undefined
              ? [mappedPath]
              : routeKey === '/'
                ? ['/index.md']
                : [`${routeKey}/index.md`, `${routeKey}.md`];
          for (const candidate of candidates) {
            const loaded = await options.loadMarkdownMirror(candidate, request, env);
            if (loaded !== undefined) {
              return finalize(createMarkdownResponse(loaded, request.method));
            }
          }
        }
      }

      if (options.fallback !== undefined) {
        return finalize(await options.fallback(request, env, ctx));
      }

      return finalize(new Response('Not Found', { status: 404 }));
    },
  };
}
