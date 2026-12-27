'use client';

import {
  QuireLink,
  toLocalizedHref,
  useQuireConfig,
  useQuireLocale,
  type QuireFooterSlotProps,
  type QuireSlotProps,
  type QuireThemeSlots,
} from '@judexlabs/quire/theme';
import type { ReactElement } from 'react';
import { EcosystemSwitcher, type EcosystemSwitcherProps } from './ecosystem-switcher.tsx';
import { JudexFooter, type JudexFooterProps } from './judex-footer.tsx';
import { JudexMark, type JudexMarkProps } from './judex-mark.tsx';
import {
  resolveJudexSlotOptions,
  toEcosystemLocale,
  type JudexSlotOptions,
} from './judex-slot-options.ts';
import { useEcosystemCatalog } from './use-ecosystem-catalog.ts';

/**
 * Judex Labs HeaderBrand slot combining the 06B Meridian Split home link and EcosystemSwitcher.
 */
export function HeaderBrand({ slotOptions }: QuireSlotProps): ReactElement {
  const config = useQuireConfig();
  const localeState = useQuireLocale();
  const locale = toEcosystemLocale(localeState.code);
  const opts = resolveJudexSlotOptions(slotOptions);
  const homeHref = config.i18n !== undefined ? toLocalizedHref('/', localeState.code, config) : '/';

  return (
    <div data-slot="judex-header-brand" className="flex shrink-0 items-center gap-2.5">
      <QuireLink
        href={homeHref}
        aria-label="Judex Labs"
        className="inline-flex items-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <JudexMark size={20} />
      </QuireLink>
      <EcosystemSwitcher
        currentProductId={opts.product ?? null}
        locale={locale}
        catalogUrl={opts.catalogUrl}
      />
    </div>
  );
}

/**
 * Judex Labs Footer slot rendering the standardized bilingual organization footer.
 */
export function Footer(props: QuireFooterSlotProps): ReactElement {
  return <JudexFooter {...props} />;
}

export const JUDEX_THEME_SLOTS: QuireThemeSlots = {
  HeaderBrand,
  Footer,
};

export default JUDEX_THEME_SLOTS;

export {
  EcosystemSwitcher,
  JudexFooter,
  JudexMark,
  useEcosystemCatalog,
  type EcosystemSwitcherProps,
  type JudexFooterProps,
  type JudexMarkProps,
  type JudexSlotOptions,
};
