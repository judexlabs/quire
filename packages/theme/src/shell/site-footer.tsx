'use client';

import type { ReactElement } from 'react';
import { QuireLink } from '../context/navigation.tsx';
import { useQuireConfig, useQuireLocale, useQuireSlotOptions } from '../context/quire-context.tsx';
import { useQuireSlots } from '../context/slots.tsx';
import { resolveLocalizedText } from '../lib/i18n.ts';
import { isExternalHref, toLocalizedHref } from '../lib/url.ts';
import { cn } from '../lib/utils.ts';

export interface SiteFooterProps {
  readonly className?: string;
}

/**
 * Default neutral footer or consumer-supplied `Footer` slot replacement.
 */
export function SiteFooter({ className }: SiteFooterProps): ReactElement | null {
  const config = useQuireConfig();
  const locale = useQuireLocale();
  const slotOptions = useQuireSlotOptions();
  const slots = useQuireSlots();
  const footer = config.theme?.footer ?? {};
  const CustomFooter = slots.Footer;

  if (CustomFooter !== undefined) {
    return <CustomFooter footer={footer} slotOptions={slotOptions} />;
  }

  const columns = footer.columns ?? [];
  const links = footer.links ?? [];
  const copyrightText = resolveLocalizedText(footer.copyright, locale.code, locale.defaultLocale);
  const noteText = resolveLocalizedText(footer.note, locale.code, locale.defaultLocale);
  const hasContent =
    columns.length > 0 || links.length > 0 || copyrightText.length > 0 || noteText.length > 0;

  if (!hasContent) {
    return null;
  }

  const resolveFooterHref = (href: string, external: boolean | undefined): string => {
    if (external === true || isExternalHref(href) || config.i18n === undefined) {
      return href;
    }
    return toLocalizedHref(href, locale.code, config);
  };

  return (
    <footer
      data-slot="quire-footer"
      data-pagefind-ignore
      className={cn('mt-auto border-t border-border bg-background', className)}
    >
      <div className="mx-auto flex w-full max-w-[88rem] flex-col gap-8 px-4 py-10 sm:px-6">
        {columns.length > 0 ? (
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-4">
            {columns.map((column) => {
              const heading = resolveLocalizedText(
                column.heading,
                locale.code,
                locale.defaultLocale,
              );
              return (
                <div key={heading} className="flex flex-col gap-2.5">
                  <p className="font-mono text-[0.6875rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                    {heading}
                  </p>
                  <ul className="flex flex-col gap-1.5">
                    {column.links.map((link) => (
                      <li key={`${heading}-${link.href}`}>
                        <QuireLink
                          href={resolveFooterHref(link.href, link.external)}
                          target={link.external ? '_blank' : undefined}
                          className="text-sm text-muted-foreground transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45"
                        >
                          {resolveLocalizedText(link.label, locale.code, locale.defaultLocale)}
                        </QuireLink>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        ) : null}

        <div className="flex flex-col gap-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            {copyrightText.length > 0 ? <p>{copyrightText}</p> : null}
            {noteText.length > 0 ? <p className="text-xs">{noteText}</p> : null}
          </div>
          {links.length > 0 ? (
            <nav aria-label="Footer links" className="flex flex-wrap items-center gap-4">
              {links.map((link) => (
                <QuireLink
                  key={link.href}
                  href={resolveFooterHref(link.href, link.external)}
                  target={link.external ? '_blank' : undefined}
                  className="transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45"
                >
                  {resolveLocalizedText(link.label, locale.code, locale.defaultLocale)}
                </QuireLink>
              ))}
            </nav>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
