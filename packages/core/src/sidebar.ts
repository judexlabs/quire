import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { DocRecord } from './content.ts';
import { resolveLocaleDir, resolveLocalizedText, toLocalizedPath } from './i18n.ts';
import type { ResolvedQuireConfig, SidebarGroup, SidebarItem } from './types.ts';

export interface ResolveSidebarOptions {
  readonly locale?: string;
}

const metaEntrySchema = z.union([
  z.string().min(1),
  z.object({
    title: z.string().min(1).optional(),
    order: z.number().finite().optional(),
    collapsed: z.boolean().optional(),
  }),
]);

interface NormalizedMetaEntry {
  readonly title?: string;
  readonly order?: number;
  readonly collapsed?: boolean;
}

interface DirectoryMeta {
  readonly title?: string;
  readonly order?: number;
  readonly collapsed?: boolean;
  readonly entries: Readonly<Record<string, NormalizedMetaEntry>>;
}

interface SortableItem {
  readonly key: string;
  readonly order: number;
  readonly isIndex: boolean;
  readonly item: SidebarItem;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

function normalizeEntry(raw: unknown): NormalizedMetaEntry | undefined {
  const parsed = metaEntrySchema.safeParse(raw);
  if (!parsed.success) {
    return undefined;
  }
  if (typeof parsed.data === 'string') {
    return { title: parsed.data };
  }
  return parsed.data;
}

function readDirectoryMeta(dirPath: string): DirectoryMeta {
  const metaPath = path.join(dirPath, '_meta.json');
  let rawText: string;
  try {
    rawText = readFileSync(metaPath, 'utf8');
  } catch {
    return { entries: {} };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { entries: {} };
  }
  if (!isRecord(parsed)) {
    return { entries: {} };
  }

  const title =
    typeof parsed['title'] === 'string' && parsed['title'].trim().length > 0
      ? parsed['title'].trim()
      : undefined;
  const order =
    typeof parsed['order'] === 'number' && Number.isFinite(parsed['order'])
      ? parsed['order']
      : undefined;
  const collapsed = typeof parsed['collapsed'] === 'boolean' ? parsed['collapsed'] : undefined;

  const entries: Record<string, NormalizedMetaEntry> = {};
  const nestedItems = parsed['items'];
  if (isRecord(nestedItems)) {
    for (const [key, value] of Object.entries(nestedItems)) {
      const normalized = normalizeEntry(value);
      if (normalized !== undefined) {
        entries[key] = normalized;
      }
    }
  }
  for (const [key, value] of Object.entries(parsed)) {
    if (key === 'title' || key === 'order' || key === 'collapsed' || key === 'items') {
      continue;
    }
    const normalized = normalizeEntry(value);
    if (normalized !== undefined) {
      entries[key] = normalized;
    }
  }

  return {
    ...(title !== undefined ? { title } : {}),
    ...(order !== undefined ? { order } : {}),
    ...(collapsed !== undefined ? { collapsed } : {}),
    entries,
  };
}

function titleCaseSegment(segment: string): string {
  return segment
    .split(/[-_]+/)
    .filter((word) => word.length > 0)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function selectDocsForLocale(
  docs: readonly DocRecord[],
  config: ResolvedQuireConfig,
  requestedLocale: string | undefined,
): { readonly selected: readonly DocRecord[]; readonly locale: string } {
  if (requestedLocale !== undefined) {
    return {
      selected: docs.filter((doc) => doc.locale === requestedLocale),
      locale: requestedLocale,
    };
  }
  const distinctLocales = new Set(docs.map((doc) => doc.locale));
  if (distinctLocales.size <= 1) {
    const onlyLocale = docs[0]?.locale ?? config.i18n?.defaultLocale ?? 'en';
    return { selected: docs, locale: onlyLocale };
  }
  const defaultLocale = config.i18n?.defaultLocale ?? 'en';
  const filtered = docs.filter((doc) => doc.locale === defaultLocale);
  return filtered.length > 0
    ? { selected: filtered, locale: defaultLocale }
    : { selected: docs, locale: defaultLocale };
}

function normalizeSlugKey(raw: string): string {
  const clean = raw.trim().replace(/^\/+|\/+$/g, '');
  return clean === 'index' ? '' : clean;
}

function resolveExplicitItems(
  items: readonly SidebarItem[],
  docsBySlug: ReadonlyMap<string, DocRecord>,
  locale: string,
  config: ResolvedQuireConfig,
): SidebarItem[] {
  return items.map((item) => {
    const matchedDoc =
      item.slug !== undefined ? docsBySlug.get(normalizeSlugKey(item.slug)) : undefined;
    const resolvedHref =
      item.href ??
      matchedDoc?.routePath ??
      (item.slug !== undefined
        ? toLocalizedPath(
            item.slug.length === 0
              ? config.docs.basePath
              : `${config.docs.basePath === '/' ? '' : config.docs.basePath}/${normalizeSlugKey(item.slug)}`,
            locale,
            config,
          )
        : undefined);
    const resolvedChildren =
      item.items !== undefined
        ? resolveExplicitItems(item.items, docsBySlug, locale, config)
        : undefined;

    return {
      title: resolveLocalizedText(item.title, locale, config.i18n?.defaultLocale ?? 'en'),
      ...(item.slug !== undefined ? { slug: item.slug } : {}),
      ...(resolvedHref !== undefined ? { href: resolvedHref } : {}),
      ...(item.badge !== undefined ? { badge: item.badge } : {}),
      ...(resolvedChildren !== undefined ? { items: resolvedChildren } : {}),
    };
  });
}

function sortItems(items: readonly SortableItem[]): SidebarItem[] {
  return [...items]
    .sort((left, right) => {
      if (left.order !== right.order) {
        return left.order - right.order;
      }
      if (left.isIndex !== right.isIndex) {
        return left.isIndex ? -1 : 1;
      }
      return compareStrings(left.key, right.key);
    })
    .map((entry) => entry.item);
}

function buildDocSortable(
  doc: DocRecord,
  parentMeta: DirectoryMeta,
  itemStem: string,
): SortableItem {
  const override = Object.hasOwn(parentMeta.entries, itemStem)
    ? parentMeta.entries[itemStem]
    : undefined;
  const order = doc.order ?? override?.order ?? Number.POSITIVE_INFINITY;
  const title = doc.sidebarLabel ?? override?.title ?? doc.title;
  const baseName = path.basename(doc.filePath).replace(/\.(mdx|md)$/i, '');
  return {
    key: itemStem,
    order,
    isIndex: baseName === 'index',
    item: {
      title,
      slug: doc.slug,
      href: doc.routePath,
    },
  };
}

function buildNestedItems(
  docs: readonly DocRecord[],
  currentRelDir: string,
  localeAbsDir: string,
): SidebarItem[] {
  const currentMeta = readDirectoryMeta(path.join(localeAbsDir, currentRelDir));
  const directItems: SortableItem[] = [];
  const childDirs = new Map<string, DocRecord[]>();

  for (const doc of docs) {
    const relFromCurrent = path
      .relative(path.join(localeAbsDir, currentRelDir), doc.filePath)
      .split(path.sep)
      .join('/');
    const segments = relFromCurrent.split('/');
    if (segments.length === 1) {
      const stem = segments[0]?.replace(/\.(mdx|md)$/i, '') ?? '';
      directItems.push(buildDocSortable(doc, currentMeta, stem));
    } else {
      const dirName = segments[0] ?? '';
      const list = childDirs.get(dirName) ?? [];
      list.push(doc);
      childDirs.set(dirName, list);
    }
  }

  for (const [dirName, dirDocs] of childDirs.entries()) {
    const subRelDir = path.posix.join(currentRelDir, dirName);
    const dirMeta = readDirectoryMeta(path.join(localeAbsDir, subRelDir));
    const parentOverride = Object.hasOwn(currentMeta.entries, dirName)
      ? currentMeta.entries[dirName]
      : undefined;
    const title = dirMeta.title ?? parentOverride?.title ?? titleCaseSegment(dirName);
    const order = dirMeta.order ?? parentOverride?.order ?? Number.POSITIVE_INFINITY;
    directItems.push({
      key: dirName,
      order,
      isIndex: false,
      item: {
        title,
        items: buildNestedItems(dirDocs, subRelDir, localeAbsDir),
      },
    });
  }

  return sortItems(directItems);
}

/**
 * Resolves either an explicit `SidebarGroup[]` config or an automatic directory-based
 * sidebar sorted by frontmatter `order`, filename order, and optional `_meta.json` metadata.
 */
export function resolveSidebar(
  docs: readonly DocRecord[],
  config: ResolvedQuireConfig,
  options?: ResolveSidebarOptions,
): readonly SidebarGroup[] {
  const { selected, locale } = selectDocsForLocale(docs, config, options?.locale);
  if (config.docs.sidebar !== 'auto') {
    const docsBySlug = new Map(selected.map((doc) => [normalizeSlugKey(doc.slug), doc]));
    const defaultLocale = config.i18n?.defaultLocale ?? 'en';
    return config.docs.sidebar.map((group) => ({
      title: resolveLocalizedText(group.title, locale, defaultLocale),
      ...(group.collapsed !== undefined ? { collapsed: group.collapsed } : {}),
      items: resolveExplicitItems(group.items, docsBySlug, locale, config),
    }));
  }

  const localeAbsDir = path.resolve(config.rootDir, resolveLocaleDir(config, locale));
  const rootMeta = readDirectoryMeta(localeAbsDir);
  const rootDocs: SortableItem[] = [];
  const topGroups = new Map<string, DocRecord[]>();

  for (const doc of selected) {
    const relPath = path.relative(localeAbsDir, doc.filePath).split(path.sep).join('/');
    if (relPath.startsWith('..')) {
      rootDocs.push(buildDocSortable(doc, rootMeta, doc.slug || 'index'));
      continue;
    }
    const segments = relPath.split('/');
    if (segments.length === 1) {
      const stem = segments[0]?.replace(/\.(mdx|md)$/i, '') ?? '';
      rootDocs.push(buildDocSortable(doc, rootMeta, stem));
    } else {
      const groupDir = segments[0] ?? '';
      const list = topGroups.get(groupDir) ?? [];
      list.push(doc);
      topGroups.set(groupDir, list);
    }
  }

  const groups: SidebarGroup[] = [];
  if (rootDocs.length > 0) {
    groups.push({
      title: rootMeta.title ?? 'Overview',
      ...(rootMeta.collapsed !== undefined ? { collapsed: rootMeta.collapsed } : {}),
      items: sortItems(rootDocs),
    });
  }

  const sortedDirGroups = [...topGroups.entries()].map(([dirName, dirDocs]) => {
    const dirMeta = readDirectoryMeta(path.join(localeAbsDir, dirName));
    const parentOverride = Object.hasOwn(rootMeta.entries, dirName)
      ? rootMeta.entries[dirName]
      : undefined;
    const minDocOrder = dirDocs.reduce(
      (min, doc) => Math.min(min, doc.order ?? Number.POSITIVE_INFINITY),
      Number.POSITIVE_INFINITY,
    );
    const title = dirMeta.title ?? parentOverride?.title ?? titleCaseSegment(dirName);
    const collapsed = dirMeta.collapsed ?? parentOverride?.collapsed;
    const order = dirMeta.order ?? parentOverride?.order ?? minDocOrder;
    return {
      dirName,
      order,
      group: {
        title,
        ...(collapsed !== undefined ? { collapsed } : {}),
        items: buildNestedItems(dirDocs, dirName, localeAbsDir),
      } satisfies SidebarGroup,
    };
  });

  sortedDirGroups.sort((left, right) => {
    if (left.order !== right.order) {
      return left.order - right.order;
    }
    return compareStrings(left.dirName, right.dirName);
  });

  for (const entry of sortedDirGroups) {
    groups.push(entry.group);
  }

  return groups;
}
