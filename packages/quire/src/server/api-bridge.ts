import type { QuireApiContext } from '@judexlabs/quire-core';

export interface ExecutionContextLike {
  readonly waitUntil?: (promise: Promise<unknown>) => void;
}

export type QuireApiHandler = (
  request: Request,
  context: QuireApiContext & {
    readonly url: URL;
    readonly data: Readonly<Record<string, unknown>>;
  },
) => Response | Promise<Response>;

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export type QuireApiRouteModule = Partial<Record<HttpMethod, QuireApiHandler>>;

export interface QuireApiRouteEntry {
  readonly path: string;
  readonly handlers: QuireApiRouteModule;
}

const HTTP_METHODS: readonly HttpMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
];

function splitSegments(pathname: string): string[] {
  return pathname.split('/').filter((segment) => segment.length > 0);
}

function stripBaseFromPathname(pathname: string, base: string): string {
  const cleanBase = base.trim();
  const basePrefix =
    cleanBase === '' || cleanBase === '/' ? '' : `/${cleanBase.replace(/^\/+|\/+$/g, '')}`;
  const leading = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (basePrefix.length === 0) {
    return leading;
  }
  if (leading === basePrefix || leading === `${basePrefix}/`) {
    return '/';
  }
  if (leading.startsWith(`${basePrefix}/`)) {
    return leading.slice(basePrefix.length);
  }
  return leading;
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function patternSpecificity(pattern: string): number {
  const segments = splitSegments(pattern);
  let score = 0;
  for (const segment of segments) {
    if (segment === '$' || (segment.startsWith('[...') && segment.endsWith(']'))) {
      score += 1;
    } else if (
      segment.startsWith('$') ||
      segment.startsWith(':') ||
      (segment.startsWith('[') && segment.endsWith(']'))
    ) {
      score += 10;
    } else {
      score += 100;
    }
  }
  return score;
}

function matchSegments(
  patternSegments: readonly string[],
  incomingSegments: readonly string[],
): Record<string, string> | undefined {
  const params: Record<string, string> = {};
  for (let i = 0; i < patternSegments.length; i += 1) {
    const pattern = patternSegments[i];
    if (pattern === undefined) {
      return undefined;
    }
    if (pattern === '$' || (pattern.startsWith('[...') && pattern.endsWith(']'))) {
      const paramName = pattern === '$' ? '_splat' : pattern.slice(4, -1);
      params[paramName] = incomingSegments.slice(i).map(safeDecode).join('/');
      return params;
    }
    const incoming = incomingSegments[i];
    if (incoming === undefined) {
      return undefined;
    }
    if (pattern.startsWith('$') || pattern.startsWith(':')) {
      params[pattern.slice(1)] = safeDecode(incoming);
      continue;
    }
    if (pattern.startsWith('[') && pattern.endsWith(']')) {
      params[pattern.slice(1, -1)] = safeDecode(incoming);
      continue;
    }
    if (pattern !== incoming) {
      return undefined;
    }
  }
  return patternSegments.length === incomingSegments.length ? params : undefined;
}

/**
 * Matches a request pathname against registered `src/api/*` route entries by specificity
 * (static segments > dynamic params > splats).
 */
export function matchApiRoute(
  pathname: string,
  routes: readonly QuireApiRouteEntry[],
  base: string,
):
  | { readonly route: QuireApiRouteEntry; readonly params: Readonly<Record<string, string>> }
  | undefined {
  const incomingSegments = splitSegments(stripBaseFromPathname(pathname, base));
  const sorted = [...routes].sort(
    (left, right) => patternSpecificity(right.path) - patternSpecificity(left.path),
  );
  for (const route of sorted) {
    const params = matchSegments(splitSegments(route.path), incomingSegments);
    if (params !== undefined) {
      return { route, params };
    }
  }
  return undefined;
}

/**
 * Dispatches matching `src/api/*` requests to Web Fetch handlers with `{ params, url, env, waitUntil, data }`.
 * Returns `undefined` when no API route matches.
 */
export async function dispatchApiRequest(
  request: Request,
  url: URL,
  routes: readonly QuireApiRouteEntry[],
  options: {
    readonly base: string;
    readonly env?: unknown;
    readonly ctx?: ExecutionContextLike;
    readonly data: Readonly<Record<string, unknown>>;
  },
): Promise<Response | undefined> {
  const matched = matchApiRoute(url.pathname, routes, options.base);
  if (!matched) {
    return undefined;
  }

  const method = request.method.toUpperCase() as HttpMethod;
  const handler =
    matched.route.handlers[method] ?? (method === 'HEAD' ? matched.route.handlers.GET : undefined);

  if (!handler) {
    const allowed = HTTP_METHODS.filter(
      (candidate) => matched.route.handlers[candidate] !== undefined,
    );
    if (allowed.includes('GET') && !allowed.includes('HEAD')) {
      allowed.push('HEAD');
    }
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        allow: allowed.join(', '),
      },
    });
  }

  const envRecord =
    typeof options.env === 'object' && options.env !== null
      ? (options.env as Readonly<Record<string, unknown>>)
      : undefined;
  const waitUntil =
    options.ctx?.waitUntil !== undefined
      ? (promise: Promise<unknown>) => {
          options.ctx?.waitUntil?.(promise);
        }
      : undefined;

  try {
    const response = await handler(request, {
      params: matched.params,
      url,
      ...(envRecord !== undefined ? { env: envRecord } : {}),
      ...(waitUntil !== undefined ? { waitUntil } : {}),
      data: options.data,
    });
    if (method === 'HEAD' && matched.route.handlers.HEAD === undefined) {
      return new Response(null, {
        status: response.status,
        statusText: response.statusText,
        headers: new Headers(response.headers),
      });
    }
    return response;
  } catch {
    return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
      status: 500,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }
}
