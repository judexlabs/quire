'use client';

import {
  QuireLink,
  resolveLocalizedText,
  rewriteBaseHref,
  useQuireLocale,
  useQuireNavigation,
  type QuireFooterSlotProps,
} from '@judexlabs/quire/theme';
import type { ReactElement } from 'react';
import type { EcosystemLocale } from '../catalog-types.ts';
import { JudexMark } from './judex-mark.tsx';
import {
  DEFAULT_CHARTER_URL_EN,
  DEFAULT_ORG_HOME_URL,
  resolveJudexSlotOptions,
  toEcosystemLocale,
} from './judex-slot-options.ts';

const DEFAULT_CHARTER_URL_ZH = 'https://github.com/judexlabs/.github/blob/release/CHARTER.zh-CN.md';
const DEFAULT_SUPPORT_EMAIL = 'support@judexlabs.com';

interface FooterCopy {
  readonly brandName: string;
  readonly charter: string;
  readonly privacy: string;
  readonly github: string;
  readonly llmsTxt: string;
  readonly footerAria: string;
  readonly externalHint: string;
  readonly copyright: string;
}

const FOOTER_COPY: Readonly<Record<EcosystemLocale, FooterCopy>> = {
  en: {
    brandName: 'Judex Labs',
    charter: 'Charter',
    privacy: 'Privacy',
    github: 'GitHub',
    llmsTxt: 'llms.txt',
    footerAria: 'Footer navigation',
    externalHint: '(opens in a new tab)',
    copyright: '© 2026 Judex Labs',
  },
  'zh-cn': {
    brandName: 'Judex Labs',
    charter: '组织章程',
    privacy: '隐私政策',
    github: 'GitHub',
    llmsTxt: 'llms.txt',
    footerAria: '页脚导航',
    externalHint: '（在新标签页中打开）',
    copyright: '© 2026 Judex Labs',
  },
};

interface FooterLinkItem {
  readonly label: string;
  readonly href: string;
  readonly external: boolean;
  readonly nativeAnchor?: boolean;
}

const FOOTER_LINK_CLASS =
  'inline-flex min-h-8 items-center whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export type JudexFooterProps = QuireFooterSlotProps;

/**
 * Standardized bilingual Judex Labs footer slot component.
 */
export function JudexFooter({ footer, slotOptions }: JudexFooterProps): ReactElement {
  const localeState = useQuireLocale();
  const { base } = useQuireNavigation();
  const locale = toEcosystemLocale(localeState.code);
  const copy = FOOTER_COPY[locale];
  const opts = resolveJudexSlotOptions(slotOptions);

  const orgBase = (opts.orgHomeUrl ?? DEFAULT_ORG_HOME_URL).replace(/\/+$/, '');
  const orgHomeHref = locale === 'zh-cn' ? `${orgBase}/zh-cn` : orgBase;
  const privacyHref = locale === 'zh-cn' ? `${orgBase}/zh-cn/privacy` : `${orgBase}/privacy`;
  const charterHref =
    opts.charterUrl !== undefined
      ? opts.charterUrl
      : locale === 'zh-cn'
        ? DEFAULT_CHARTER_URL_ZH
        : DEFAULT_CHARTER_URL_EN;

  const links: FooterLinkItem[] = [
    { label: copy.brandName, href: orgHomeHref, external: true },
    { label: copy.charter, href: charterHref, external: true },
    { label: copy.llmsTxt, href: '/llms.txt', external: false, nativeAnchor: true },
    ...(opts.repoUrl !== undefined
      ? [{ label: copy.github, href: opts.repoUrl, external: true }]
      : []),
    { label: copy.privacy, href: privacyHref, external: true },
    { label: DEFAULT_SUPPORT_EMAIL, href: `mailto:${DEFAULT_SUPPORT_EMAIL}`, external: false },
  ];

  const seenHrefs = new Set(links.map((item) => item.href));
  for (const extra of footer.links ?? []) {
    if (!seenHrefs.has(extra.href)) {
      seenHrefs.add(extra.href);
      links.push({
        label: resolveLocalizedText(extra.label, localeState.code, localeState.defaultLocale),
        href: extra.href,
        external: extra.external === true,
      });
    }
  }
  const copyrightText =
    footer.copyright !== undefined
      ? resolveLocalizedText(footer.copyright, localeState.code, localeState.defaultLocale)
      : copy.copyright;

  return (
    <footer
      data-slot="judex-footer"
      data-pagefind-ignore
      className="mt-auto border-t border-border bg-background"
    >
      <div className="mx-auto flex w-full max-w-[88rem] flex-col gap-4 px-4 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex shrink-0 items-center gap-2">
          <JudexMark size={18} />
          <span className="font-mono text-xs tracking-[0.04em] whitespace-nowrap text-muted-foreground tabular-nums">
            {copyrightText}
          </span>
        </div>

        <nav aria-label={copy.footerAria} className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {links.map((link) =>
            link.nativeAnchor === true ? (
              <a
                key={link.href}
                href={rewriteBaseHref(link.href, base)}
                className={FOOTER_LINK_CLASS}
              >
                {link.label}
              </a>
            ) : (
              <QuireLink
                key={link.href}
                href={link.href}
                target={link.external ? '_blank' : undefined}
                className={FOOTER_LINK_CLASS}
              >
                {link.label}
                {link.external ? <span className="sr-only"> {copy.externalHint}</span> : null}
              </QuireLink>
            ),
          )}
        </nav>
      </div>
    </footer>
  );
}
