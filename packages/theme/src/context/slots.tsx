'use client';

import { createContext, useContext, useMemo, type ReactElement } from 'react';
import { RubricMotionProvider } from '../lib/motion.ts';
import { QUIRE_THEME_STORAGE_KEY } from '../lib/theme-init.ts';
import { ThemeProvider, type ThemePreference } from '../lib/theme.ts';
import { useOptionalQuireConfig } from './quire-context.tsx';
import type { QuireThemeProviderProps, QuireThemeSlots } from './slot-types.ts';

const EMPTY_SLOTS: QuireThemeSlots = {};
const QuireThemeSlotsContext = createContext<QuireThemeSlots>(EMPTY_SLOTS);

function isThemePreference(value: string | null): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

function createDefaultModeStorage(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined,
  defaultColorMode: ThemePreference,
): Pick<Storage, 'getItem' | 'setItem'> {
  const resolveTarget = (): Pick<Storage, 'getItem' | 'setItem'> | null => {
    if (storage !== undefined) {
      return storage;
    }
    if (typeof window === 'undefined') {
      return null;
    }
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };

  return {
    getItem(key: string): string {
      const target = resolveTarget();
      if (target === null) {
        return defaultColorMode;
      }
      try {
        const stored = target.getItem(key);
        return isThemePreference(stored) ? stored : defaultColorMode;
      } catch {
        return defaultColorMode;
      }
    },
    setItem(key: string, value: string): void {
      const target = resolveTarget();
      if (target === null) {
        return;
      }
      target.setItem(key, value);
    },
  };
}

/**
 * Provides theme slot overrides, color-mode state honoring `defaultColorMode`, and reduced-motion configuration.
 */
export function QuireThemeProvider({
  slots,
  defaultColorMode,
  initialTheme,
  storageKey = QUIRE_THEME_STORAGE_KEY,
  storage,
  children,
}: QuireThemeProviderProps): ReactElement {
  const contextConfig = useOptionalQuireConfig();
  const resolvedDefaultMode =
    defaultColorMode ?? contextConfig?.theme?.defaultColorMode ?? 'system';
  const value = useMemo<QuireThemeSlots>(() => slots ?? EMPTY_SLOTS, [slots]);
  const effectiveStorage = useMemo(
    () =>
      resolvedDefaultMode === 'system'
        ? storage
        : createDefaultModeStorage(storage, resolvedDefaultMode),
    [storage, resolvedDefaultMode],
  );

  return (
    <QuireThemeSlotsContext.Provider value={value}>
      <ThemeProvider initialTheme={initialTheme} storageKey={storageKey} storage={effectiveStorage}>
        <RubricMotionProvider>{children}</RubricMotionProvider>
      </ThemeProvider>
    </QuireThemeSlotsContext.Provider>
  );
}

/**
 * Returns registered theme slot override components from `QuireThemeProvider`.
 */
export function useQuireSlots(): QuireThemeSlots {
  return useContext(QuireThemeSlotsContext);
}
