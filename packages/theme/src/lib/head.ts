import type { HeadTag } from '@judexlabs/quire-core';
import type { QuireSiteConfig } from '../context/quire-types.ts';
import { resolveLocalizedText } from './i18n.ts';
import { isExternalHref, rewriteBaseHref, toLocalizedHref } from './url.ts';

export interface QuirePageHeadInput {
  readonly config: QuireSiteConfig;
  readonly title: string;
  readonly description?: string;
  readonly routePath: string;
  readonly locale: string;
  readonly availableLocales?: readonly string[];
  readonly isDoc?: boolean;
  readonly noindex?: boolean;
  readonly head?: readonly HeadTag[];
  readonly jsonLd?: readonly Readonly<Record<string, unknown>>[];
}

export interface QuirePageHeadOutput {
  readonly meta: Record<string, string | boolean>[];
  readonly links: Record<string, string | boolean>[];
  readonly scripts: Record<string, string | boolean>[];
}

function toCanonicalPath(routePath: string, config: QuireSiteConfig): string {
  const cleanInput = (routePath.split(/[?#]/)[0] ?? '/').trim();
  const leading = cleanInput.startsWith('/') ? cleanInput : `/${cleanInput}`;
  const unslashed = leading.length > 1 ? leading.replace(/\/+$/, '') || '/' : leading;
  const prefixed = rewriteBaseHref(unslashed, config.site.base);
  const normalized =
    prefixed.length > 1 && prefixed.endsWith('/') ? prefixed.replace(/\/+$/, '') || '/' : prefixed;
  if (config.site.trailingSlash === 'always' && normalized !== '/') {
    return `${normalized}/`;
  }
  return normalized;
}

function toAbsoluteUrl(urlOrPath: string, config: QuireSiteConfig): string | undefined {
  if (isExternalHref(urlOrPath)) {
    return urlOrPath;
  }
  const siteUrl = config.site.url?.replace(/\/+$/, '');
  if (siteUrl === undefined || siteUrl.length === 0) {
    return undefined;
  }
  const prefixed = rewriteBaseHref(
    urlOrPath.startsWith('/') ? urlOrPath : `/${urlOrPath}`,
    config.site.base,
  );
  return `${siteUrl}${prefixed}`;
}

function formatOgLocale(lang: string): string {
  const lower = lang.toLowerCase();
  if (lower === 'en') {
    return 'en_US';
  }
  if (lower === 'zh-cn' || lower === 'zh-hans') {
    return 'zh_CN';
  }
  return lang.replaceAll('-', '_');
}

function serializeJsonLd(entry: Readonly<Record<string, unknown>>): string {
  return JSON.stringify(entry).replaceAll('<', '\\u003c');
}

function appendExtraHead(
  target: QuirePageHeadOutput,
  extraHead: readonly HeadTag[] | undefined,
): void {
  if (extraHead === undefined) {
    return;
  }
  for (const tag of extraHead) {
    if (tag.tag === 'meta' && tag.attrs !== undefined) {
      target.meta.push({ ...tag.attrs });
    } else if (tag.tag === 'link' && tag.attrs !== undefined) {
      target.links.push({ ...tag.attrs });
    } else if (tag.tag === 'script') {
      target.scripts.push({
        ...tag.attrs,
        ...(tag.children !== undefined ? { children: tag.children } : {}),
      });
    }
  }
}

/**
 * Builds complete per-page SEO metadata (canonical URL, `hreflang` alternates,
 * OpenGraph, Twitter Card, and XSS-safe JSON-LD scripts) for TanStack Start routes.
 */
export function buildQuirePageHead(input: QuirePageHeadInput): QuirePageHeadOutput {
  const { config, title, description, routePath, locale, isDoc = false, noindex = false } = input;
  const defaultLocale = config.i18n?.defaultLocale ?? 'en';
  const activeLocaleMeta = config.i18n?.locales[locale];
  const langTag = activeLocaleMeta?.lang ?? locale;
  const origin = config.site.url?.replace(/\/+$/, '');
  const hasOrigin = origin !== undefined && origin.length > 0;
  const canonicalUrl =
    hasOrigin && !noindex ? `${origin}${toCanonicalPath(routePath, config)}` : undefined;

  const siteName =
    config.seo?.ogSiteName !== undefined
      ? resolveLocalizedText(config.seo.ogSiteName, locale, defaultLocale)
      : config.site.title;
  const ogImageUrl =
    config.seo?.ogImage !== undefined ? toAbsoluteUrl(config.seo.ogImage, config) : undefined;
  const ogImageAlt =
    config.seo?.ogImageAlt !== undefined
      ? resolveLocalizedText(config.seo.ogImageAlt, locale, defaultLocale)
      : undefined;
  const twitterCard =
    config.seo?.twitterCard ?? (ogImageUrl !== undefined ? 'summary_large_image' : 'summary');

  const meta: Record<string, string | boolean>[] = [{ title }];
  if (description !== undefined && description.length > 0) {
    meta.push({ name: 'description', content: description });
  }
  if (noindex) {
    meta.push({ name: 'robots', content: 'noindex, nofollow' });
  }
  meta.push(
    { property: 'og:type', content: isDoc ? 'article' : 'website' },
    { property: 'og:site_name', content: siteName },
    { property: 'og:locale', content: formatOgLocale(langTag) },
    { property: 'og:title', content: title },
  );
  if (description !== undefined && description.length > 0) {
    meta.push({ property: 'og:description', content: description });
  }
  if (canonicalUrl !== undefined) {
    meta.push({ property: 'og:url', content: canonicalUrl });
  }
  if (ogImageUrl !== undefined) {
    meta.push({ property: 'og:image', content: ogImageUrl });
    if (ogImageAlt !== undefined && ogImageAlt.length > 0) {
      meta.push({ property: 'og:image:alt', content: ogImageAlt });
    }
  }
  meta.push(
    { name: 'twitter:card', content: twitterCard },
    { name: 'twitter:title', content: title },
  );
  if (description !== undefined && description.length > 0) {
    meta.push({ name: 'twitter:description', content: description });
  }
  if (ogImageUrl !== undefined) {
    meta.push({ name: 'twitter:image', content: ogImageUrl });
  }

  const links: Record<string, string | boolean>[] = [];
  if (canonicalUrl !== undefined && hasOrigin) {
    links.push({ rel: 'canonical', href: canonicalUrl });
    if (config.i18n !== undefined) {
      const declaredCodes = Object.keys(config.i18n.locales);
      const targetCodes = (input.availableLocales ?? declaredCodes).filter((code) =>
        Object.hasOwn(config.i18n?.locales ?? {}, code),
      );
      if (targetCodes.length > 1) {
        const sortedCodes = [...new Set(targetCodes)].sort();
        for (const code of sortedCodes) {
          const entry = config.i18n.locales[code];
          if (entry === undefined) {
            continue;
          }
          const localizedPath = toLocalizedHref(routePath, code, config);
          links.push({
            rel: 'alternate',
            hrefLang: entry.lang,
            href: `${origin}${toCanonicalPath(localizedPath, config)}`,
          });
        }
        const xDefaultCode = targetCodes.includes(defaultLocale) ? defaultLocale : sortedCodes[0];
        if (xDefaultCode !== undefined) {
          const defaultPath = toLocalizedHref(routePath, xDefaultCode, config);
          links.push({
            rel: 'alternate',
            hrefLang: 'x-default',
            href: `${origin}${toCanonicalPath(defaultPath, config)}`,
          });
        }
      }
    }
  }

  const combinedJsonLd = [...(config.seo?.jsonLd ?? []), ...(input.jsonLd ?? [])];
  const scripts: Record<string, string | boolean>[] = combinedJsonLd.map((entry) => ({
    type: 'application/ld+json',
    children: serializeJsonLd(entry),
  }));

  const output: QuirePageHeadOutput = { meta, links, scripts };
  appendExtraHead(output, input.head);
  return output;
}
