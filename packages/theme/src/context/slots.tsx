'use client';

import { createContext, useContext, useMemo, type ReactElement } from 'react';
import { RubricMotionProvider } from '../lib/motion.ts';
import { QUIRE_THEME_STORAGE_KEY } from '../lib/theme-init.ts';
import { ThemeProvider } from '../lib/theme.ts';
import type { QuireThemeProviderProps, QuireThemeSlots } from './slot-types.ts';

const EMPTY_SLOTS: QuireThemeSlots = {};
const QuireThemeSlotsContext = createContext<QuireThemeSlots>(EMPTY_SLOTS);

/**
 * Provides theme slot overrides, color-mode state, and reduced-motion configuration.
 */
export function QuireThemeProvider({
  slots,
  initialTheme,
  storageKey = QUIRE_THEME_STORAGE_KEY,
  storage,
  children,
}: QuireThemeProviderProps): ReactElement {
  const value = useMemo<QuireThemeSlots>(() => slots ?? EMPTY_SLOTS, [slots]);

  return (
    <QuireThemeSlotsContext.Provider value={value}>
      <ThemeProvider initialTheme={initialTheme} storageKey={storageKey} storage={storage}>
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
