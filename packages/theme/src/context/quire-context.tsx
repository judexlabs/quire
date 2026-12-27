'use client';

import { createContext, useContext, useMemo, type ReactElement } from 'react';
import type {
  QuireContextProviderProps,
  QuireLocaleState,
  QuireSiteConfig,
} from './quire-types.ts';

interface QuireContextValue {
  readonly config: QuireSiteConfig;
  readonly locale: QuireLocaleState;
  readonly data: Readonly<Record<string, unknown>>;
  readonly slotOptions: Readonly<Record<string, unknown>>;
}

const QuireContext = createContext<QuireContextValue | null>(null);

function resolveLocaleState(
  config: QuireSiteConfig,
  requestedLocale: string | undefined,
): QuireLocaleState {
  if (config.i18n === undefined) {
    const code = requestedLocale ?? 'en';
    return {
      code,
      label: code.toUpperCase(),
      lang: code,
      direction: 'ltr',
      defaultLocale: code,
      locales: [],
      isMultiLocale: false,
    };
  }

  const localeList = Object.values(config.i18n.locales);
  const candidateCode = requestedLocale ?? config.i18n.defaultLocale;
  const active =
    (Object.hasOwn(config.i18n.locales, candidateCode)
      ? config.i18n.locales[candidateCode]
      : undefined) ??
    config.i18n.locales[config.i18n.defaultLocale] ??
    localeList[0];

  if (active === undefined) {
    return {
      code: candidateCode,
      label: candidateCode.toUpperCase(),
      lang: candidateCode,
      direction: 'ltr',
      defaultLocale: config.i18n.defaultLocale,
      locales: [],
      isMultiLocale: false,
    };
  }

  return {
    code: active.code,
    label: active.label,
    lang: active.lang,
    direction: active.direction,
    defaultLocale: config.i18n.defaultLocale,
    locales: localeList,
    isMultiLocale: localeList.length > 1,
    ...(active.messages !== undefined ? { messages: active.messages } : {}),
  };
}

/**
 * Provides browser-safe site configuration, active locale metadata, data snapshot, and slot options.
 */
export function QuireContextProvider({
  config,
  locale,
  data,
  slotOptions,
  children,
}: QuireContextProviderProps): ReactElement {
  const value = useMemo<QuireContextValue>(
    () => ({
      config,
      locale: resolveLocaleState(config, locale),
      data: data ?? config.data ?? {},
      slotOptions: slotOptions ?? config.theme?.slotOptions ?? {},
    }),
    [config, locale, data, slotOptions],
  );

  return <QuireContext.Provider value={value}>{children}</QuireContext.Provider>;
}

function useRequiredQuireContext(hookName: string): QuireContextValue {
  const context = useContext(QuireContext);
  if (context === null) {
    throw new Error(`${hookName} must be used within a QuireContextProvider.`);
  }
  return context;
}

export function useOptionalQuireConfig(): QuireSiteConfig | undefined {
  return useContext(QuireContext)?.config;
}

export function useQuireConfig(): QuireSiteConfig {
  return useRequiredQuireContext('useQuireConfig').config;
}

export function useQuireLocale(): QuireLocaleState {
  return useRequiredQuireContext('useQuireLocale').locale;
}

export function useQuireData<TData = Readonly<Record<string, unknown>>>(): TData {
  return useRequiredQuireContext('useQuireData').data as TData;
}

export function useQuireSlotOptions<TOptions = Readonly<Record<string, unknown>>>(): TOptions {
  return useRequiredQuireContext('useQuireSlotOptions').slotOptions as TOptions;
}
