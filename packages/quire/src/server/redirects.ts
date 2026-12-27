import type { RedirectRule } from '@judexlabs/quire-core';

export interface MatchedRedirect {
  readonly location: string;
  readonly status: 301 | 302 | 307 | 308;
}

export interface MatchRedirectOptions {
  readonly base: string;
  readonly trailingSlash: 'never' | 'always';
  readonly redirects: readonly RedirectRule[];
  readonly mcpPath?: string;
}

const FILE_EXTENSION_PATTERN = /\.[a-z0-9]{1,8}$/i;
const EXTERNAL_URL_PATTERN = /^https?:\/\//i;

function normalizeBasePrefix(base: string): string {
  const trimmed = base.trim();
  if (trimmed === '' || trimmed === '/') {
    return '';
  }
  return `/${trimmed.replace(/^\/+|\/+$/g, '')}`;
}

function stripBase(pathname: string, basePrefix: string): string {
  if (basePrefix.length === 0) {
    return pathname.startsWith('/') ? pathname : `/${pathname}`;
  }
  if (pathname === basePrefix || pathname === `${basePrefix}/`) {
    return '/';
  }
  if (pathname.startsWith(`${basePrefix}/`)) {
    return pathname.slice(basePrefix.length);
  }
  return pathname.startsWith('/') ? pathname : `/${pathname}`;
}

function addBase(pathname: string, basePrefix: string): string {
  const clean = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (basePrefix.length === 0) {
    return clean;
  }
  return clean === '/' ? basePrefix : `${basePrefix}${clean}`;
}

function normalizeMatchPath(pathname: string): string {
  const collapsed = pathname.replace(/\/{2,}/g, '/');
  const leading = collapsed.startsWith('/') ? collapsed : `/${collapsed}`;
  return leading.length > 1 ? leading.replace(/\/+$/, '') || '/' : leading;
}

function sanitizeInternalTarget(target: string, basePrefix: string): string {
  if (EXTERNAL_URL_PATTERN.test(target)) {
    return target;
  }
  // SAFETY: Collapse leading slashes to prevent protocol-relative open redirects (`//evil.com`).
  const safePath = `/${target.replace(/^\/+/, '')}`;
  return basePrefix.length > 0 && safePath !== basePrefix && !safePath.startsWith(`${basePrefix}/`)
    ? addBase(safePath, basePrefix)
    : safePath;
}

function shouldSkipTrailingSlash(pathname: string, mcpPath: string | undefined): boolean {
  if (pathname === '/' || FILE_EXTENSION_PATTERN.test(pathname)) {
    return true;
  }
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    return true;
  }
  if (mcpPath !== undefined && (pathname === mcpPath || pathname.startsWith(`${mcpPath}/`))) {
    return true;
  }
  return false;
}

/**
 * Applies Quire's default baseline security headers without clobbering headers
 * already set by a route handler.
 */
export function applySecurityHeaders(headers: Headers): void {
  if (!headers.has('x-content-type-options')) {
    headers.set('x-content-type-options', 'nosniff');
  }
  if (!headers.has('referrer-policy')) {
    headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  }
  if (!headers.has('x-frame-options')) {
    headers.set('x-frame-options', 'DENY');
  }
}

/**
 * Returns a new Response with baseline security headers applied, safely handling
 * immutable Response objects returned by `fetch()` or static asset bindings.
 */
export function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  applySecurityHeaders(headers);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Matches configured `server.redirects` rules and canonical trailing-slash `301`
 * redirects while preserving query strings and guarding against open redirects.
 */
export function matchRedirect(
  url: URL,
  options: MatchRedirectOptions,
): MatchedRedirect | undefined {
  const basePrefix = normalizeBasePrefix(options.base);
  const unbasedPath = stripBase(url.pathname, basePrefix);
  const normalizedIncoming = normalizeMatchPath(unbasedPath);
  const normalizedMcp =
    options.mcpPath !== undefined ? normalizeMatchPath(options.mcpPath) : undefined;

  for (const rule of options.redirects) {
    const normalizedRuleFrom = normalizeMatchPath(rule.from);
    if (normalizedIncoming !== normalizedRuleFrom) {
      continue;
    }
    const targetBase = sanitizeInternalTarget(rule.to, basePrefix);
    const location =
      url.search.length > 0 && !targetBase.includes('?')
        ? `${targetBase}${url.search}`
        : targetBase;
    return {
      location,
      status: rule.status ?? 301,
    };
  }

  if (shouldSkipTrailingSlash(normalizedIncoming, normalizedMcp)) {
    return undefined;
  }

  if (options.trailingSlash === 'never' && unbasedPath.length > 1 && unbasedPath.endsWith('/')) {
    const target = addBase(normalizedIncoming, basePrefix);
    return {
      location: `${target}${url.search}`,
      status: 301,
    };
  }

  if (options.trailingSlash === 'always' && !unbasedPath.endsWith('/')) {
    const target = `${addBase(normalizedIncoming, basePrefix)}/`;
    return {
      location: `${target}${url.search}`,
      status: 301,
    };
  }

  return undefined;
}
