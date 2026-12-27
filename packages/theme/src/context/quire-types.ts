import type {
  FooterConfig,
  NavItem,
  ResolvedLocaleConfig,
  SidebarGroup,
} from '@judexlabs/quire-core';
import type { ReactNode } from 'react';

export interface QuireSiteConfig {
  readonly site: {
    readonly title: string;
    readonly description?: string;
    readonly url?: string;
    readonly base: string;
    readonly trailingSlash?: 'never' | 'always';
  };
  readonly i18n?: {
    readonly defaultLocale: string;
    readonly locales: Readonly<Record<string, ResolvedLocaleConfig>>;
  };
  readonly docs?: {
    readonly basePath?: string;
    readonly sidebar?: 'auto' | readonly SidebarGroup[];
  };
  readonly theme?: {
    readonly nav?: readonly NavItem[];
    readonly footer?: FooterConfig;
    readonly slotOptions?: Readonly<Record<string, unknown>>;
    readonly defaultColorMode?: 'system' | 'light' | 'dark';
  };
  readonly search?: {
    readonly provider?: 'pagefind' | 'none';
  };
  readonly data?: Readonly<Record<string, unknown>>;
}

export interface QuireLocaleState {
  readonly code: string;
  readonly label: string;
  readonly lang: string;
  readonly direction: 'ltr' | 'rtl';
  readonly defaultLocale: string;
  readonly locales: readonly ResolvedLocaleConfig[];
  readonly isMultiLocale: boolean;
}

export interface QuireContextProviderProps {
  readonly config: QuireSiteConfig;
  readonly locale?: string;
  readonly data?: Readonly<Record<string, unknown>>;
  readonly slotOptions?: Readonly<Record<string, unknown>>;
  readonly children: ReactNode;
}
