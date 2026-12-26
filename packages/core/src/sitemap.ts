import { toLocalizedPath } from './i18n.ts';
import type { ResolvedQuireConfig } from './types.ts';

export interface CanonicalRouteEntry {
  readonly path: string;
  readonly locale?: string;
  readonly lastmod?: string;
  readonly changefreq?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  readonly priority?: number;
  readonly alternates?: Readonly<Record<string, string>>;
  readonly noindex?: boolean;
}

const FILE_EXTENSION_PATTERN = /\.[a-z0-9]{1,8}$/i;

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function compareStrings(left: string, right: string): number {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

function isExcludedRoute(routePath: string): boolean {
  const clean = routePath.split(/[?#]/)[0]?.replace(/\/+$/, '') || '/';
  return clean === '/404' || clean === '/404.html';
}

function toCanonicalPath(routePath: string, config: ResolvedQuireConfig): string {
  const cleanInput = (routePath.split(/[?#]/)[0] ?? '/').trim();
  const leading = cleanInput.startsWith('/') ? cleanInput : `/${cleanInput}`;
  const isAssetFile = FILE_EXTENSION_PATTERN.test(leading);

  let stripped = leading.length > 1 ? leading.replace(/\/+$/, '') || '/' : leading;
  const basePrefix = config.site.base === '/' ? '' : config.site.base.replace(/\/+$/, '');
  if (basePrefix.length > 0 && stripped !== basePrefix && !stripped.startsWith(`${basePrefix}/`)) {
    stripped = stripped === '/' ? basePrefix : `${basePrefix}${stripped}`;
  }

  if (isAssetFile) {
    return stripped;
  }
  if (config.site.trailingSlash === 'always') {
    return stripped === '/' ? '/' : `${stripped}/`;
  }
  return stripped;
}

function toCanonicalUrl(routePath: string, config: ResolvedQuireConfig): string {
  const canonicalPath = toCanonicalPath(routePath, config);
  if (config.site.url === undefined) {
    return canonicalPath;
  }
  const origin = config.site.url.replace(/\/+$/, '');
  return `${origin}${canonicalPath}`;
}

function stripBasePrefix(routePath: string, config: ResolvedQuireConfig): string {
  const clean = (routePath.split(/[?#]/)[0] ?? '/').trim();
  const leading = clean.startsWith('/') ? clean : `/${clean}`;
  if (config.site.base === '/') {
    return leading;
  }
  const basePrefix = config.site.base.replace(/\/+$/, '');
  if (leading === basePrefix || leading === `${basePrefix}/`) {
    return '/';
  }
  if (leading.startsWith(`${basePrefix}/`)) {
    return leading.slice(basePrefix.length);
  }
  return leading;
}

function buildAutoAlternates(
  routes: readonly CanonicalRouteEntry[],
  config: ResolvedQuireConfig,
): ReadonlyMap<string, Readonly<Record<string, string>>> {
  const groups = new Map<string, Map<string, string>>();
  if (!config.i18n) {
    return new Map();
  }

  const defaultLocale = config.i18n.defaultLocale;
  for (const route of routes) {
    if (route.noindex || isExcludedRoute(route.path)) {
      continue;
    }
    const unbasedPath = stripBasePrefix(route.path, config);
    const baseKey = toLocalizedPath(unbasedPath, defaultLocale, config);
    const inferredLocale =
      route.locale ??
      Object.keys(config.i18n.locales).find(
        (code) =>
          code !== defaultLocale &&
          (unbasedPath === `/${code}` || unbasedPath.startsWith(`/${code}/`)),
      ) ??
      defaultLocale;
    const map = groups.get(baseKey) ?? new Map<string, string>();
    map.set(inferredLocale, toCanonicalUrl(route.path, config));
    groups.set(baseKey, map);
  }

  const resolved = new Map<string, Record<string, string>>();
  for (const [baseKey, map] of groups.entries()) {
    const obj: Record<string, string> = {};
    for (const [localeCode, href] of [...map.entries()].sort(([a], [b]) => compareStrings(a, b))) {
      const lang = config.i18n.locales[localeCode]?.lang ?? localeCode;
      obj[lang] = href;
    }
    const defaultHref = map.get(defaultLocale) ?? [...map.values()][0];
    if (defaultHref !== undefined) {
      obj['x-default'] = defaultHref;
    }
    resolved.set(baseKey, obj);
  }
  return resolved;
}

/**
 * Emits an XML sitemap with canonical URLs respecting `site.base` and `site.trailingSlash`,
 * plus complete `xhtml:link` `hreflang` alternates (including `x-default`) for multi-locale sites.
 */
export function buildSitemapXml(
  routes: readonly CanonicalRouteEntry[],
  config: ResolvedQuireConfig,
): string {
  const filtered = routes.filter((route) => !route.noindex && !isExcludedRoute(route.path));
  const autoAlternates = buildAutoAlternates(filtered, config);
  const byLoc = new Map<string, CanonicalRouteEntry>();

  for (const route of filtered) {
    const loc = toCanonicalUrl(route.path, config);
    if (!byLoc.has(loc)) {
      byLoc.set(loc, route);
    }
  }

  const includeXhtml =
    Boolean(config.i18n) || filtered.some((route) => route.alternates !== undefined);
  const header = includeXhtml
    ? '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'
    : '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">';

  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', header];
  const sortedEntries = [...byLoc.entries()].sort(([left], [right]) => compareStrings(left, right));

  for (const [loc, route] of sortedEntries) {
    lines.push('  <url>');
    lines.push(`    <loc>${escapeXml(loc)}</loc>`);
    if (route.lastmod !== undefined) {
      lines.push(`    <lastmod>${escapeXml(route.lastmod)}</lastmod>`);
    }
    if (route.changefreq !== undefined) {
      lines.push(`    <changefreq>${escapeXml(route.changefreq)}</changefreq>`);
    }
    if (route.priority !== undefined) {
      lines.push(`    <priority>${route.priority.toFixed(1)}</priority>`);
    }

    let alternates: Readonly<Record<string, string>> | undefined;
    if (route.alternates !== undefined) {
      const explicit: Record<string, string> = {};
      for (const [localeCode, altPath] of Object.entries(route.alternates)) {
        const lang =
          localeCode === 'x-default'
            ? 'x-default'
            : (config.i18n?.locales[localeCode]?.lang ?? localeCode);
        explicit[lang] = toCanonicalUrl(altPath, config);
      }
      if (!Object.hasOwn(explicit, 'x-default') && config.i18n) {
        const defaultLang =
          config.i18n.locales[config.i18n.defaultLocale]?.lang ?? config.i18n.defaultLocale;
        const fallback = explicit[defaultLang] ?? Object.values(explicit)[0];
        if (fallback !== undefined) {
          explicit['x-default'] = fallback;
        }
      }
      alternates = explicit;
    } else if (config.i18n) {
      const baseKey = toLocalizedPath(
        stripBasePrefix(route.path, config),
        config.i18n.defaultLocale,
        config,
      );
      alternates = autoAlternates.get(baseKey);
    }

    if (alternates !== undefined) {
      const keys = Object.keys(alternates).sort((a, b) => {
        if (a === 'x-default') {
          return 1;
        }
        if (b === 'x-default') {
          return -1;
        }
        return compareStrings(a, b);
      });
      for (const hreflang of keys) {
        const href = alternates[hreflang];
        if (href !== undefined) {
          lines.push(
            `    <xhtml:link rel="alternate" hreflang="${escapeXml(hreflang)}" href="${escapeXml(href)}" />`,
          );
        }
      }
    }

    lines.push('  </url>');
  }

  lines.push('</urlset>');
  return `${lines.join('\n')}\n`;
}

/**
 * Generates `robots.txt`, appending the canonical `Sitemap:` directive when
 * `seo.sitemap` and `site.url` are both configured.
 */
export function buildRobotsTxt(config: ResolvedQuireConfig): string {
  const lines = ['User-agent: *', 'Allow: /'];
  if (config.seo.sitemap && config.site.url !== undefined) {
    lines.push('', `Sitemap: ${toCanonicalUrl('/sitemap.xml', config)}`);
  }
  return `${lines.join('\n')}\n`;
}
