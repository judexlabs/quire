export const JUDEX_DEFAULT_SECURITY_HEADERS = [
  ['X-Content-Type-Options', 'nosniff'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['X-Frame-Options', 'DENY'],
] as const;

/**
 * Builds the default Cloudflare Workers Static Assets `_headers` file
 * with Judex Labs security headers and immutable caching for hashed assets.
 */
export function buildJudexCloudflareHeaders(base = '/'): string {
  const normalizedBase = base === '/' ? '/' : `/${base.replace(/^\/+|\/+$/g, '')}/`;
  const assetsPattern = `${normalizedBase}assets/*`;
  const headerLines = JUDEX_DEFAULT_SECURITY_HEADERS.map(([name, value]) => `  ${name}: ${value}`);
  return [
    '/*',
    ...headerLines,
    '',
    assetsPattern,
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
  ].join('\n');
}
