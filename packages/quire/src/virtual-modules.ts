import path from 'node:path';
import {
  resolveLocalizedText,
  type DocRecord,
  type ResolvedQuireConfig,
  type SidebarGroup,
  type SidebarItem,
} from '@judexlabs/quire-core';

export interface VirtualModuleState {
  readonly docs: readonly DocRecord[];
  readonly sidebars: Readonly<Record<string, readonly SidebarGroup[]>>;
  readonly themeSlotModules?: readonly string[];
  readonly mdxComponentModules?: readonly string[];
  readonly data?: Readonly<Record<string, unknown>>;
}

export const VIRTUAL_MODULE_IDS = [
  'virtual:quire/config',
  'virtual:quire/docs-manifest',
  'virtual:quire/theme',
  'virtual:quire/mdx-components',
  'virtual:quire/data',
] as const;

type VirtualModuleId = (typeof VIRTUAL_MODULE_IDS)[number];

const VIRTUAL_ID_SET = new Set<string>(VIRTUAL_MODULE_IDS);
const VIRTUAL_PREFIX = '\0';
const VIRTUAL_SUFFIX = '.ts';

const SLOT_NAMES = [
  'HeaderBrand',
  'HeaderActions',
  'HeaderExtra',
  'SidebarTop',
  'SidebarBottom',
  'DocHeaderBefore',
  'DocFooterAfter',
  'Footer',
  'NotFound',
] as const;

/**
 * Resolves known `virtual:quire/*` module specifiers to `\0virtual:quire/*.ts`
 * so Vite transforms TypeScript and `import.meta.glob` deterministically.
 */
export function resolveVirtualModuleId(id: string): string | null {
  if (VIRTUAL_ID_SET.has(id)) {
    return `${VIRTUAL_PREFIX}${id}${VIRTUAL_SUFFIX}`;
  }
  return null;
}

function toPosix(filePath: string): string {
  return filePath.split(path.sep).join('/');
}

function toModuleImportPath(rootDir: string, modulePath: string): string {
  const absPath = path.isAbsolute(modulePath) ? modulePath : path.resolve(rootDir, modulePath);
  const rel = path.relative(rootDir, absPath);
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
    return `/${toPosix(rel)}`;
  }
  return toPosix(absPath);
}

function serializeBrowserConfig(config: ResolvedQuireConfig): Record<string, unknown> {
  return {
    site: {
      title: config.site.title,
      description: config.site.description,
      ...(config.site.url !== undefined ? { url: config.site.url } : {}),
      base: config.site.base,
      trailingSlash: config.site.trailingSlash,
    },
    ...(config.i18n !== undefined ? { i18n: config.i18n } : {}),
    docs: {
      basePath: config.docs.basePath,
      ...(config.docs.sidebar !== 'auto' ? { sidebar: config.docs.sidebar } : {}),
      ...(config.docs.editLink !== undefined ? { editLink: config.docs.editLink } : {}),
    },
    seo: {
      ...(config.seo.ogImage !== undefined ? { ogImage: config.seo.ogImage } : {}),
      ...(config.seo.ogImageAlt !== undefined ? { ogImageAlt: config.seo.ogImageAlt } : {}),
      ...(config.seo.ogSiteName !== undefined ? { ogSiteName: config.seo.ogSiteName } : {}),
      ...(config.seo.twitterCard !== undefined ? { twitterCard: config.seo.twitterCard } : {}),
      ...(config.seo.jsonLd.length > 0 ? { jsonLd: config.seo.jsonLd } : {}),
    },
    theme: {
      nav: config.theme.nav,
      footer: config.theme.footer,
      slotOptions: config.theme.slotOptions,
      defaultColorMode: config.theme.defaultColorMode,
    },
    search: {
      provider: config.search.provider,
    },
  };
}

interface FlatSidebarLink {
  readonly label: string;
  readonly href: string;
}

interface BreadcrumbLink {
  readonly label: string;
  readonly href: string | null;
}

function flattenSidebarLinks(
  items: readonly SidebarItem[],
  locale: string,
  defaultLocale: string,
  out: FlatSidebarLink[],
): void {
  for (const item of items) {
    if (item.href !== undefined) {
      out.push({
        label: resolveLocalizedText(item.title, locale, defaultLocale),
        href: item.href,
      });
    }
    if (item.items !== undefined && item.items.length > 0) {
      flattenSidebarLinks(item.items, locale, defaultLocale, out);
    }
  }
}

function normalizeRouteKey(routePath: string): string {
  const trimmed = routePath.split(/[?#]/)[0] ?? '/';
  if (trimmed === '/' || trimmed === '') {
    return '/';
  }
  return trimmed.replace(/\/+$/, '') || '/';
}

function findBreadcrumbTrail(
  groups: readonly SidebarGroup[],
  targetRouteKey: string,
  currentTitle: string,
  docsBaseLabel: string,
  docsRootHref: string,
  locale: string,
  defaultLocale: string,
): BreadcrumbLink[] {
  const trail: BreadcrumbLink[] = [];
  if (normalizeRouteKey(docsRootHref) !== targetRouteKey) {
    trail.push({ label: docsBaseLabel, href: docsRootHref });
  }
  for (const group of groups) {
    const flat: FlatSidebarLink[] = [];
    flattenSidebarLinks(group.items, locale, defaultLocale, flat);
    if (flat.some((item) => normalizeRouteKey(item.href) === targetRouteKey)) {
      const groupTitle = resolveLocalizedText(group.title, locale, defaultLocale);
      if (groupTitle !== 'Overview' && groupTitle !== '概览' && groupTitle !== docsBaseLabel) {
        trail.push({ label: groupTitle, href: null });
      }
      break;
    }
  }
  trail.push({ label: currentTitle, href: null });
  return trail;
}

function buildDocsManifestModule(config: ResolvedQuireConfig, runtime: VirtualModuleState): string {
  const docsDir = config.docs.dir === '.' ? '' : config.docs.dir.replace(/^\/+|\/+$/g, '');
  const globPattern =
    docsDir.length > 0
      ? `/${docsDir}/**/*.{md,mdx}`
      : ['/**/*.{md,mdx}', '!**/node_modules/**', '!**/.quire/**', '!**/dist/**'];

  const defaultLocale = config.i18n?.defaultLocale ?? 'en';
  const flatByLocale = new Map<string, FlatSidebarLink[]>();
  const rootHrefByLocale = new Map<string, string>();
  for (const [locale, groups] of Object.entries(runtime.sidebars)) {
    const flat: FlatSidebarLink[] = [];
    for (const group of groups) {
      flattenSidebarLinks(group.items, locale, defaultLocale, flat);
    }
    flatByLocale.set(locale, flat);
    const defaultHref =
      config.i18n && locale !== config.i18n.defaultLocale
        ? config.docs.basePath === '/'
          ? `/${locale}`
          : `/${locale}${config.docs.basePath}`
        : config.docs.basePath;
    rootHrefByLocale.set(locale, flat[0]?.href ?? defaultHref);
  }

  const entries = runtime.docs.map((doc) => {
    const routeKey = normalizeRouteKey(doc.routePath);
    const globKey = toModuleImportPath(config.rootDir, doc.filePath);
    const relFilePath = toPosix(path.relative(config.rootDir, doc.filePath));
    const editUrl =
      config.docs.editLink !== undefined
        ? config.docs.editLink.pattern.replaceAll(':path', relFilePath)
        : undefined;
    const sidebar = runtime.sidebars[doc.locale] ?? [];
    const flat = flatByLocale.get(doc.locale) ?? [];
    const index = flat.findIndex((item) => normalizeRouteKey(item.href) === routeKey);
    const prev = index > 0 ? (flat[index - 1] ?? null) : null;
    const next = index >= 0 && index + 1 < flat.length ? (flat[index + 1] ?? null) : null;
    const docsRootHref = rootHrefByLocale.get(doc.locale) ?? config.docs.basePath;
    const docsBaseLabel =
      config.i18n?.locales[doc.locale]?.messages?.docsLabel ??
      (doc.locale.toLowerCase().startsWith('zh') ? '文档' : 'Docs');
    const breadcrumbs = findBreadcrumbTrail(
      sidebar,
      routeKey,
      doc.title,
      docsBaseLabel,
      docsRootHref,
      doc.locale,
      defaultLocale,
    );

    return {
      locale: doc.locale,
      slug: doc.slug,
      routePath: doc.routePath,
      routeKey,
      markdownPath: doc.markdownPath,
      globKey,
      filePath: relFilePath,
      ...(editUrl !== undefined ? { editUrl } : {}),
      title: doc.title,
      description: doc.description,
      frontmatter: doc.frontmatter,
      breadcrumbs,
      prev,
      next,
    };
  });

  return [
    `const docLoaders = import.meta.glob(${JSON.stringify(globPattern)});`,
    `export const sidebars = ${JSON.stringify(runtime.sidebars)};`,
    `export const docsManifest = ${JSON.stringify(entries)};`,
    'const docsByRouteKey = new Map(docsManifest.map((entry) => [entry.routeKey, entry]));',
    'const resolvedModules = new Map();',
    'const pendingModules = new Map();',
    'function normalizeKey(routePath) {',
    "  const clean = String(routePath || '/').split(/[?#]/)[0] || '/';",
    "  return clean === '/' ? '/' : clean.replace(/\\/+$/, '') || '/';",
    '}',
    'export function getDocEntry(routePath) {',
    '  return docsByRouteKey.get(normalizeKey(routePath));',
    '}',
    'export function getSidebar(locale) {',
    '  return sidebars[locale] ?? [];',
    '}',
    'export function getCachedDocModule(routePath) {',
    '  const entry = getDocEntry(routePath);',
    '  return entry ? resolvedModules.get(entry.globKey) : undefined;',
    '}',
    'export async function loadDocModule(routePath) {',
    '  const entry = getDocEntry(routePath);',
    '  if (!entry) return undefined;',
    '  const cached = resolvedModules.get(entry.globKey);',
    '  if (cached) return cached;',
    '  let promise = pendingModules.get(entry.globKey);',
    '  if (!promise) {',
    '    const loader = docLoaders[entry.globKey];',
    '    if (!loader) {',
    '      throw new Error(`Missing doc module loader for ${entry.globKey}`);',
    '    }',
    '    promise = loader().then((mod) => {',
    '      resolvedModules.set(entry.globKey, mod);',
    '      return mod;',
    '    });',
    '    pendingModules.set(entry.globKey, promise);',
    '  }',
    '  return promise;',
    '}',
    '',
  ].join('\n');
}

function buildThemeSlotsModule(
  config: ResolvedQuireConfig,
  modulePaths: readonly string[],
): string {
  const imports = modulePaths.map(
    (modulePath, index) =>
      `import * as slotMod${index} from ${JSON.stringify(toModuleImportPath(config.rootDir, modulePath))};`,
  );
  const merges = modulePaths.map((_modulePath, index) => `extractSlots(slotMod${index})`);
  return [
    ...imports,
    `const SLOT_NAMES = ${JSON.stringify(SLOT_NAMES)};`,
    'function extractSlots(mod) {',
    '  const out = {};',
    "  if (mod && mod.default && typeof mod.default === 'object') {",
    '    Object.assign(out, mod.default);',
    '  }',
    '  for (const name of SLOT_NAMES) {',
    '    if (mod && mod[name] !== undefined) out[name] = mod[name];',
    '  }',
    '  return out;',
    '}',
    `export const themeSlots = Object.assign({}, ${merges.join(', ')});`,
    'export default themeSlots;',
    '',
  ].join('\n');
}

function buildMdxComponentsModule(
  config: ResolvedQuireConfig,
  modulePaths: readonly string[],
): string {
  const imports = modulePaths.map(
    (modulePath, index) =>
      `import * as mdxMod${index} from ${JSON.stringify(toModuleImportPath(config.rootDir, modulePath))};`,
  );
  const merges = modulePaths.map((_modulePath, index) => `extractComponents(mdxMod${index})`);
  return [
    "import { DEFAULT_MDX_COMPONENTS } from '@judexlabs/quire/theme';",
    ...imports,
    'function extractComponents(mod) {',
    '  if (!mod) return {};',
    "  if (mod.mdxComponents && typeof mod.mdxComponents === 'object') return mod.mdxComponents;",
    "  if (mod.default && typeof mod.default === 'object') return mod.default;",
    '  const out = {};',
    '  for (const [key, value] of Object.entries(mod)) {',
    "    if (key !== 'default' && key !== 'mdxComponents' && value !== undefined) out[key] = value;",
    '  }',
    '  return out;',
    '}',
    `export const mdxComponents = Object.assign({}, DEFAULT_MDX_COMPONENTS${merges.length > 0 ? `, ${merges.join(', ')}` : ''});`,
    'export default mdxComponents;',
    '',
  ].join('\n');
}

/**
 * Emits the ES module source for a resolved `\0virtual:quire/*.ts` virtual module ID.
 */
export function buildVirtualModuleCode(
  resolvedId: string,
  config: ResolvedQuireConfig,
  runtime: VirtualModuleState,
): string | null {
  if (!resolvedId.startsWith(VIRTUAL_PREFIX) || !resolvedId.endsWith(VIRTUAL_SUFFIX)) {
    return null;
  }
  const virtualId = resolvedId.slice(VIRTUAL_PREFIX.length, -VIRTUAL_SUFFIX.length);
  if (!VIRTUAL_ID_SET.has(virtualId)) {
    return null;
  }

  switch (virtualId as VirtualModuleId) {
    case 'virtual:quire/config': {
      const serialized = JSON.stringify(serializeBrowserConfig(config));
      return `export const config = ${serialized};\nexport default config;\n`;
    }
    case 'virtual:quire/docs-manifest':
      return buildDocsManifestModule(config, runtime);
    case 'virtual:quire/theme':
      return buildThemeSlotsModule(config, runtime.themeSlotModules ?? config.theme.slotModules);
    case 'virtual:quire/mdx-components': {
      const modules = runtime.mdxComponentModules ?? config.mdx.componentModules;
      return buildMdxComponentsModule(config, modules);
    }
    case 'virtual:quire/data': {
      const serialized = JSON.stringify(runtime.data ?? config.data);
      return `export const data = ${serialized};\nexport default data;\n`;
    }
  }
}
