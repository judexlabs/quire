import type { ThemePreference } from './theme.ts';

export const QUIRE_THEME_STORAGE_KEY = 'quire-theme';

export interface ThemeInitScriptOptions {
  readonly defaultColorMode?: ThemePreference;
  readonly storageKey?: string;
}

/**
 * Builds a minimal inline script that applies the resolved color mode before first paint to prevent theme flash.
 */
export function createThemeInitScript(options?: ThemeInitScriptOptions): string {
  const defaultMode = options?.defaultColorMode ?? 'system';
  const storageKey = options?.storageKey ?? QUIRE_THEME_STORAGE_KEY;
  const serializedKey = JSON.stringify(storageKey);
  const serializedDefault = JSON.stringify(defaultMode);

  return `(()=>{try{var k=${serializedKey};var d=${serializedDefault};var s=window.localStorage.getItem(k);var p=s==='light'||s==='dark'||s==='system'?s:d;var m=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;var dark=p==='dark'||(p==='system'&&m);var r=document.documentElement;r.classList.toggle('dark',dark);r.style.colorScheme=dark?'dark':'light';}catch{}})();`;
}

export const THEME_INIT_SCRIPT = createThemeInitScript();
