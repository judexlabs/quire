'use client';

import { useCallback, useMemo, useRef, type ReactElement } from 'react';
import { useQuireNavigation } from '../context/navigation.tsx';
import { useQuireLocale } from '../context/quire-context.tsx';
import { useQuireMessages } from '../context/use-quire-messages.ts';
import { DocsSearchDialog, type DocsSearchResult } from '../docs/docs-search-dialog.tsx';
import { renderSafeMarkedExcerpt } from '../docs/search-helpers.ts';
import { normalizeBase, rewriteBaseHref } from '../lib/url.ts';

interface PagefindHitData {
  readonly url: string;
  readonly excerpt?: string;
  readonly meta?: {
    readonly title?: string;
    readonly lang?: string;
    readonly locale?: string;
  };
  readonly filters?: Readonly<Record<string, readonly string[]>>;
}

interface PagefindHit {
  readonly id: string;
  readonly data: () => Promise<PagefindHitData>;
}

export interface PagefindModule {
  readonly init?: () => Promise<void>;
  readonly search: (
    query: string,
    options?: { readonly filters?: Readonly<Record<string, readonly string[]>> },
  ) => Promise<{ readonly results: readonly PagefindHit[] }>;
}

export interface SearchDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly loadPagefind?: (scriptUrl: string) => Promise<PagefindModule>;
}

const MAX_RESULTS = 12;

/**
 * Resolves the Pagefind browser bundle URL respecting any configured subpath `base`.
 */
export function resolvePagefindScriptUrl(base: string): string {
  return `${normalizeBase(base)}pagefind/pagefind.js`;
}

async function defaultLoadPagefind(scriptUrl: string): Promise<PagefindModule> {
  const mod = (await import(/* @vite-ignore */ scriptUrl)) as PagefindModule;
  if (typeof mod.init === 'function') {
    await mod.init();
  }
  return mod;
}

function matchesLocale(data: PagefindHitData, activeLocale: string): boolean {
  const target = activeLocale.toLowerCase();
  const metaLang = data.meta?.lang ?? data.meta?.locale;
  if (metaLang !== undefined && metaLang.length > 0) {
    return metaLang.toLowerCase() === target;
  }
  const filterLangs = data.filters?.['lang'];
  if (filterLangs !== undefined && filterLangs.length > 0) {
    return filterLangs.some((entry) => entry.toLowerCase() === target);
  }
  return true;
}

/**
 * Pagefind-backed documentation search dialog with subpath-aware script loading and locale filtering.
 */
export function SearchDialog({
  open,
  onOpenChange,
  loadPagefind = defaultLoadPagefind,
}: SearchDialogProps): ReactElement {
  const { base, navigate } = useQuireNavigation();
  const locale = useQuireLocale();
  const messages = useQuireMessages();
  const scriptUrl = useMemo(() => resolvePagefindScriptUrl(base), [base]);
  const loaderCacheRef = useRef<{
    readonly loader: (url: string) => Promise<PagefindModule>;
    readonly url: string;
    readonly promise: Promise<PagefindModule>;
  } | null>(null);

  const getPagefind = useCallback((): Promise<PagefindModule> => {
    const cached = loaderCacheRef.current;
    if (cached !== null && cached.loader === loadPagefind && cached.url === scriptUrl) {
      return cached.promise;
    }
    const promise = loadPagefind(scriptUrl).catch((error: unknown) => {
      if (loaderCacheRef.current?.promise === promise) {
        loaderCacheRef.current = null;
      }
      throw error;
    });
    loaderCacheRef.current = { loader: loadPagefind, url: scriptUrl, promise };
    return promise;
  }, [loadPagefind, scriptUrl]);

  const handleSearch = useCallback(
    async (query: string): Promise<readonly DocsSearchResult[]> => {
      const pagefind = await getPagefind();
      const options = locale.isMultiLocale ? { filters: { lang: [locale.code] } } : undefined;
      const response = await pagefind.search(query, options);
      const slice = response.results.slice(0, MAX_RESULTS);
      const hydrated = await Promise.all(
        slice.map(async (hit) => ({
          id: hit.id,
          data: await hit.data(),
        })),
      );

      const items: DocsSearchResult[] = [];
      for (const entry of hydrated) {
        if (locale.isMultiLocale && !matchesLocale(entry.data, locale.code)) {
          continue;
        }
        items.push({
          id: entry.id,
          url: rewriteBaseHref(entry.data.url, base),
          title: entry.data.meta?.title ?? entry.data.url,
          excerpt:
            entry.data.excerpt !== undefined && entry.data.excerpt.length > 0
              ? renderSafeMarkedExcerpt(entry.data.excerpt)
              : undefined,
        });
      }
      return items;
    },
    [base, getPagefind, locale.code, locale.isMultiLocale],
  );

  return (
    <DocsSearchDialog
      open={open}
      onOpenChange={onOpenChange}
      onSearch={handleSearch}
      onNavigate={navigate}
      labels={{
        title: messages.searchDocs,
        placeholder: messages.searchPlaceholder,
        emptyPrompt: messages.searchEmptyPrompt,
        loading: messages.searchLoading,
        noResults: messages.searchNoResults,
        unavailable: messages.searchUnavailable,
        closeLabel: messages.searchClose,
        navigateHint: messages.searchNavigateHint,
        selectHint: messages.searchSelectHint,
        closeHint: messages.searchCloseHint,
      }}
    />
  );
}
