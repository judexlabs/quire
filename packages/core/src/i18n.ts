import path from 'node:path';
import { QuireConfigError } from './config.ts';
import type { LocalizedText, ResolvedQuireConfig } from './types.ts';

/**
 * Resolves a string or locale-keyed text map with fallback to `defaultLocale`
 * and then the first declared entry.
 */
export function resolveLocalizedText(
  value: LocalizedText | undefined,
  locale: string,
  defaultLocale = 'en',
): string {
  if (value === undefined) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (Object.hasOwn(value, locale) && value[locale] !== undefined) {
    return value[locale];
  }
  if (Object.hasOwn(value, defaultLocale) && value[defaultLocale] !== undefined) {
    return value[defaultLocale];
  }
  const first = Object.values(value)[0];
  return first ?? '';
}

function assertSafeRelativeSegment(raw: string, fieldName: string): void {
  const posix = raw.replace(/\\/g, '/');
  if (
    path.isAbsolute(raw) ||
    /^[A-Za-z]:[\\/]/.test(raw) ||
    posix.startsWith('/') ||
    posix.split('/').includes('..')
  ) {
    throw new QuireConfigError(
      'QUIRE-CFG-003',
      `${fieldName} must be a relative path inside the project without ".." traversal (received "${raw}").`,
    );
  }
}

function normalizeRelativeSegment(segment: string): string {
  const cleaned = segment
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+|\/+$/g, '');
  return cleaned;
}

function splitUrlSuffix(pathname: string): { pathPart: string; suffix: string } {
  const hashIndex = pathname.indexOf('#');
  const queryIndex = pathname.indexOf('?');
  let splitIndex = -1;
  if (hashIndex !== -1 && queryIndex !== -1) {
    splitIndex = Math.min(hashIndex, queryIndex);
  } else if (hashIndex !== -1) {
    splitIndex = hashIndex;
  } else if (queryIndex !== -1) {
    splitIndex = queryIndex;
  }
  if (splitIndex === -1) {
    return { pathPart: pathname, suffix: '' };
  }
  return {
    pathPart: pathname.slice(0, splitIndex),
    suffix: pathname.slice(splitIndex),
  };
}

/**
 * Resolves the content directory (relative to rootDir) for a locale.
 * Single-locale sites always map to `config.docs.dir`.
 * Multi-locale sites default to `<docs.dir>/<locale>` unless `locales[code].dir` overrides it.
 */
export function resolveLocaleDir(config: ResolvedQuireConfig, locale: string): string {
  const docsDir = normalizeRelativeSegment(config.docs.dir) || 'docs';
  if (!config.i18n) {
    return docsDir;
  }
  const entry = config.i18n.locales[locale];
  if (!Object.hasOwn(config.i18n.locales, locale) || !entry) {
    throw new QuireConfigError(
      'QUIRE-CFG-005',
      `Locale "${locale}" is not declared in i18n.locales.`,
      `Available locales: ${Object.keys(config.i18n.locales).join(', ')}.`,
    );
  }
  if (entry.dir === undefined) {
    return path.posix.join(docsDir, locale);
  }
  assertSafeRelativeSegment(entry.dir, `i18n.locales.${locale}.dir`);
  const override = normalizeRelativeSegment(entry.dir);
  if (override === '' || override === '.') {
    return docsDir;
  }
  return path.posix.join(docsDir, override);
}

/**
 * Maps a site pathname onto the requested locale idempotently, stripping any
 * existing non-default locale prefix and honoring `site.trailingSlash`.
 */
export function toLocalizedPath(
  pathname: string,
  locale: string,
  config: ResolvedQuireConfig,
): string {
  const { pathPart, suffix } = splitUrlSuffix(pathname);
  const leading = pathPart.startsWith('/') ? pathPart : `/${pathPart}`;
  const clean = leading.length > 1 ? leading.replace(/\/+$/, '') || '/' : leading;

  if (!config.i18n) {
    const adjusted = config.site.trailingSlash === 'always' && clean !== '/' ? `${clean}/` : clean;
    return `${adjusted}${suffix}`;
  }

  if (!Object.hasOwn(config.i18n.locales, locale)) {
    throw new QuireConfigError(
      'QUIRE-CFG-005',
      `Locale "${locale}" is not declared in i18n.locales.`,
      `Available locales: ${Object.keys(config.i18n.locales).join(', ')}.`,
    );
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

/**
 * Maps a documentation route path to its unambiguous static Markdown mirror path.
 * Index routes map to `.../index.md`; leaf doc routes map to `.../<slug>.md`.
 */
export function toMarkdownMirrorPath(docRoutePath: string): string {
  const { pathPart } = splitUrlSuffix(docRoutePath);
  const leading = pathPart.startsWith('/') ? pathPart : `/${pathPart}`;

  if (leading === '/') {
    return '/index.md';
  }
  if (leading.endsWith('.md')) {
    return leading;
  }
  if (leading.endsWith('/')) {
    return `${leading}index.md`;
  }
  const segments = leading.split('/').filter((segment) => segment.length > 0);
  if (segments.at(-1) === 'docs') {
    return `${leading}/index.md`;
  }
  return `${leading}.md`;
}
