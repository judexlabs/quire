const EXTERNAL_HREF_PATTERN = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)/;

function splitUrlSuffix(href: string): { readonly pathPart: string; readonly suffix: string } {
  const hashIndex = href.indexOf('#');
  const queryIndex = href.indexOf('?');
  let splitIndex = -1;
  if (hashIndex !== -1 && queryIndex !== -1) {
    splitIndex = Math.min(hashIndex, queryIndex);
  } else if (hashIndex !== -1) {
    splitIndex = hashIndex;
  } else if (queryIndex !== -1) {
    splitIndex = queryIndex;
  }
  if (splitIndex === -1) {
    return { pathPart: href, suffix: '' };
  }
  return {
    pathPart: href.slice(0, splitIndex),
    suffix: href.slice(splitIndex),
  };
}

function normalizeBasePrefix(base: string): string {
  const trimmed = base.trim().replace(/^\/+/, '').replace(/\/+$/, '');
  return trimmed.length === 0 ? '' : `/${trimmed}`;
}

/**
 * Normalizes a site `base` path so it always starts and ends with `/`.
 */
export function normalizeBase(base: string | undefined): string {
  if (base === undefined) {
    return '/';
  }
  const prefix = normalizeBasePrefix(base);
  return prefix.length === 0 ? '/' : `${prefix}/`;
}

/**
 * Returns `true` when `href` targets an external origin, protocol-relative URL, or URI scheme.
 */
export function isExternalHref(href: string): boolean {
  return EXTERNAL_HREF_PATTERN.test(href);
}

/**
 * Prefixes root-relative paths with `base` while preserving external URLs, anchors, and already-prefixed paths.
 */
export function rewriteBaseHref(href: string, base: string): string {
  const prefix = normalizeBasePrefix(base);
  if (prefix.length === 0 || !href.startsWith('/') || href.startsWith('//')) {
    return href;
  }
  if (
    href === prefix ||
    href.startsWith(`${prefix}/`) ||
    href.startsWith(`${prefix}?`) ||
    href.startsWith(`${prefix}#`)
  ) {
    return href;
  }
  return href === '/' ? `${prefix}/` : `${prefix}${href}`;
}

/**
 * Strips a configured `base` prefix from a pathname so locale and nav matching operate on site-relative paths.
 */
export function stripBasePrefix(pathname: string, base: string): string {
  const prefix = normalizeBasePrefix(base);
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (prefix.length === 0) {
    return normalized;
  }
  if (normalized === prefix) {
    return '/';
  }
  if (normalized.startsWith(`${prefix}/`)) {
    return normalized.slice(prefix.length);
  }
  return normalized;
}

interface LocalizedHrefConfig {
  readonly site: {
    readonly base: string;
    readonly trailingSlash?: 'never' | 'always';
  };
  readonly i18n?: {
    readonly defaultLocale: string;
    readonly locales: Readonly<Record<string, unknown>>;
  };
}

/**
 * Browser-safe equivalent of `toLocalizedPath`: maps a pathname onto `locale` and respects `trailingSlash`.
 */
export function toLocalizedHref(
  pathname: string,
  locale: string,
  config: LocalizedHrefConfig,
): string {
  const { pathPart, suffix } = splitUrlSuffix(pathname);
  const relativePath = stripBasePrefix(pathPart, config.site.base);
  const clean = relativePath.length > 1 ? relativePath.replace(/\/+$/, '') || '/' : relativePath;

  if (config.i18n === undefined) {
    const adjusted = config.site.trailingSlash === 'always' && clean !== '/' ? `${clean}/` : clean;
    return `${adjusted}${suffix}`;
  }

  let unprefixed = clean;
  for (const code of Object.keys(config.i18n.locales)) {
    if (code === config.i18n.defaultLocale) {
      continue;
    }
    const prefix = `/${code}`;
    if (unprefixed === prefix) {
      unprefixed = '/';
      break;
    }
    if (unprefixed.startsWith(`${prefix}/`)) {
      unprefixed = unprefixed.slice(prefix.length);
      break;
    }
  }

  const localized =
    locale === config.i18n.defaultLocale
      ? unprefixed
      : unprefixed === '/'
        ? `/${locale}`
        : `/${locale}${unprefixed}`;

  const withTrailing =
    config.site.trailingSlash === 'always' && localized !== '/' ? `${localized}/` : localized;
  return `${withTrailing}${suffix}`;
}
