'use client';

import type { ReactElement } from 'react';
import { QuireLink } from '../context/navigation.tsx';
import { useQuireConfig, useQuireSlotOptions } from '../context/quire-context.tsx';
import { useQuireSlots } from '../context/slots.tsx';
import { cn } from '../lib/utils.ts';

export interface SiteFooterProps {
  readonly className?: string;
}

/**
 * Default neutral footer or consumer-supplied `Footer` slot replacement.
 */
export function SiteFooter({ className }: SiteFooterProps): ReactElement | null {
  const config = useQuireConfig();
  const slotOptions = useQuireSlotOptions();
  const slots = useQuireSlots();
  const footer = config.theme?.footer ?? {};
  const CustomFooter = slots.Footer;

  if (CustomFooter !== undefined) {
    return <CustomFooter footer={footer} slotOptions={slotOptions} />;
  }

  const columns = footer.columns ?? [];
  const links = footer.links ?? [];
  const hasContent =
    columns.length > 0 ||
    links.length > 0 ||
    (footer.copyright !== undefined && footer.copyright.length > 0) ||
    (footer.note !== undefined && footer.note.length > 0);

  if (!hasContent) {
    return null;
  }

  return (
    <footer
      data-slot="quire-footer"
      data-pagefind-ignore
      className={cn('mt-auto border-t border-border bg-background', className)}
    >
      <div className="mx-auto flex w-full max-w-[88rem] flex-col gap-8 px-4 py-10 sm:px-6">
        {columns.length > 0 ? (
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-4">
            {columns.map((column) => (
              <div key={column.heading} className="flex flex-col gap-2.5">
                <p className="font-mono text-[0.6875rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                  {column.heading}
                </p>
                <ul className="flex flex-col gap-1.5">
                  {column.links.map((link) => (
                    <li key={`${column.heading}-${link.href}`}>
                      <QuireLink
                        href={link.href}
                        target={link.external ? '_blank' : undefined}
                        className="text-sm text-muted-foreground transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45"
                      >
                        {link.label}
                      </QuireLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : null}

        <div className="flex flex-col gap-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            {footer.copyright !== undefined ? <p>{footer.copyright}</p> : null}
            {footer.note !== undefined ? <p className="text-xs">{footer.note}</p> : null}
          </div>
          {links.length > 0 ? (
            <nav aria-label="Footer links" className="flex flex-wrap items-center gap-4">
              {links.map((link) => (
                <QuireLink
                  key={link.href}
                  href={link.href}
                  target={link.external ? '_blank' : undefined}
                  className="transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45"
                >
                  {link.label}
                </QuireLink>
              ))}
            </nav>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
