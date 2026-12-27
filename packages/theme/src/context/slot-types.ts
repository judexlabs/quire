import type { FooterConfig } from '@judexlabs/quire-core';
import type { ComponentType, ReactNode } from 'react';
import type { ThemePreference } from '../lib/theme.ts';

export interface QuireSlotProps<
  TOptions extends Readonly<Record<string, unknown>> = Readonly<Record<string, unknown>>,
> {
  readonly slotOptions: TOptions;
}

export interface QuireDocSlotProps<
  TOptions extends Readonly<Record<string, unknown>> = Readonly<Record<string, unknown>>,
> extends QuireSlotProps<TOptions> {
  readonly title: string;
  readonly description?: string;
  readonly slug?: string;
  readonly filePath?: string;
  readonly markdownPath?: string;
  readonly editUrl?: string;
}

export interface QuireFooterSlotProps<
  TOptions extends Readonly<Record<string, unknown>> = Readonly<Record<string, unknown>>,
> extends QuireSlotProps<TOptions> {
  readonly footer: FooterConfig;
}

export interface QuireNotFoundSlotProps<
  TOptions extends Readonly<Record<string, unknown>> = Readonly<Record<string, unknown>>,
> extends QuireSlotProps<TOptions> {
  readonly pathname: string;
}

export interface QuireThemeSlots {
  readonly HeaderBrand?: ComponentType<QuireSlotProps>;
  readonly HeaderActions?: ComponentType<QuireSlotProps>;
  readonly HeaderExtra?: ComponentType<QuireSlotProps>;
  readonly SidebarTop?: ComponentType<QuireSlotProps>;
  readonly SidebarBottom?: ComponentType<QuireSlotProps>;
  readonly DocHeaderBefore?: ComponentType<QuireDocSlotProps>;
  readonly DocFooterAfter?: ComponentType<QuireDocSlotProps>;
  readonly Footer?: ComponentType<QuireFooterSlotProps>;
  readonly NotFound?: ComponentType<QuireNotFoundSlotProps>;
}

export interface QuireThemeProviderProps {
  readonly slots?: QuireThemeSlots;
  readonly defaultColorMode?: ThemePreference;
  readonly initialTheme?: ThemePreference;
  readonly storageKey?: string;
  readonly storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  readonly children: ReactNode;
}
