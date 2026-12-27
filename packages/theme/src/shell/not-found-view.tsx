'use client';

import type { ReactElement } from 'react';
import { QuireLink, useQuireNavigation } from '../context/navigation.tsx';
import { useQuireSlotOptions } from '../context/quire-context.tsx';
import { useQuireSlots } from '../context/slots.tsx';
import { cn } from '../lib/utils.ts';

export interface NotFoundViewProps {
  readonly className?: string;
}

/**
 * Default 404 screen or consumer-supplied `NotFound` slot override.
 */
export function NotFoundView({ className }: NotFoundViewProps): ReactElement {
  const { pathname } = useQuireNavigation();
  const slotOptions = useQuireSlotOptions();
  const slots = useQuireSlots();
  const CustomNotFound = slots.NotFound;

  if (CustomNotFound !== undefined) {
    return <CustomNotFound pathname={pathname} slotOptions={slotOptions} />;
  }

  return (
    <section
      data-slot="quire-not-found"
      className={cn(
        'mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-4 px-4 py-20 text-center sm:px-6',
        className,
      )}
    >
      <p className="font-mono text-sm font-medium text-muted-foreground">404</p>
      <h1 className="text-3xl font-semibold tracking-[-0.025em] text-foreground">Page not found</h1>
      <p className="text-sm text-muted-foreground">
        No document matched{' '}
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono">{pathname}</code>.
      </p>
      <QuireLink
        href="/"
        className="mt-2 inline-flex h-9 items-center rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45"
      >
        Return home
      </QuireLink>
    </section>
  );
}
