export interface ResolvedMarkdownMirror {
  readonly path: string;
  readonly body: string;
}

function parseQuality(rawParams: readonly string[]): number {
  for (const param of rawParams) {
    const [key, value] = param.split('=').map((part) => part.trim());
    if (key?.toLowerCase() === 'q' && value !== undefined) {
      const parsed = Number.parseFloat(value);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) {
        return parsed;
      }
      return 0;
    }
  }
  return 1;
}

/**
 * Returns true when the HTTP `Accept` header explicitly favors `text/markdown`
 * (ignoring wildcard fallbacks sent by standard browsers and honoring `q=0`).
 */
export function prefersMarkdown(acceptHeader: string | null): boolean {
  if (acceptHeader === null || acceptHeader.trim().length === 0) {
    return false;
  }

  let markdownQ: number | undefined;
  let htmlQ = 0;

  for (const part of acceptHeader.split(',')) {
    const segments = part.split(';').map((segment) => segment.trim());
    const mediaType = segments[0]?.toLowerCase();
    if (!mediaType) {
      continue;
    }
    const q = parseQuality(segments.slice(1));
    if (mediaType === 'text/markdown') {
      markdownQ = markdownQ === undefined ? q : Math.max(markdownQ, q);
    } else if (mediaType === 'text/html' || mediaType === 'application/xhtml+xml') {
      htmlQ = Math.max(htmlQ, q);
    }
  }

  if (markdownQ === undefined || markdownQ <= 0) {
    return false;
  }
  return markdownQ >= htmlQ;
}

function normalizeRoutePath(pathname: string, base: string): string {
  const cleanBase = base.trim();
  const basePrefix =
    cleanBase === '' || cleanBase === '/' ? '' : `/${cleanBase.replace(/^\/+|\/+$/g, '')}`;
  let unbased = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (basePrefix.length > 0) {
    if (unbased === basePrefix || unbased === `${basePrefix}/`) {
      unbased = '/';
    } else if (unbased.startsWith(`${basePrefix}/`)) {
      unbased = unbased.slice(basePrefix.length);
    }
  }
  return unbased.length > 1 ? unbased.replace(/\/+$/, '') || '/' : unbased;
}

/**
 * Resolves a request pathname to its static Markdown mirror candidate paths and body.
 * Prefers `routeToMirrorPath` when provided to disambiguate routes such as `/docs/docs`.
 */
export function resolveMarkdownMirror(
  pathname: string,
  base: string,
  mirrors: Readonly<Record<string, string>>,
  routeToMirrorPath?: Readonly<Record<string, string>>,
): ResolvedMarkdownMirror | undefined {
  const routeKey = normalizeRoutePath(pathname, base);
  const mappedPath =
    routeToMirrorPath !== undefined && Object.hasOwn(routeToMirrorPath, routeKey)
      ? routeToMirrorPath[routeKey]
      : undefined;

  if (mappedPath !== undefined && Object.hasOwn(mirrors, mappedPath)) {
    const body = mirrors[mappedPath];
    if (body !== undefined) {
      return { path: mappedPath, body };
    }
  }

  const candidates = routeKey === '/' ? ['/index.md'] : [`${routeKey}/index.md`, `${routeKey}.md`];

  for (const candidate of candidates) {
    if (Object.hasOwn(mirrors, candidate)) {
      const body = mirrors[candidate];
      if (body !== undefined) {
        return { path: candidate, body };
      }
    }
  }

  return undefined;
}

/**
 * Builds the `text/markdown; charset=utf-8` negotiation response with `Vary: Accept`.
 */
export function createMarkdownResponse(body: string, method: string): Response {
  return new Response(method === 'HEAD' ? null : body, {
    status: 200,
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      vary: 'Accept',
    },
  });
}
