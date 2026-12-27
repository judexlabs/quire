'use client';

import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { useQuireConfig } from '../context/quire-context.tsx';
import { useQuireMessages } from '../context/use-quire-messages.ts';
import { cn } from '../lib/utils.ts';
import { SearchDialog } from './search-dialog.tsx';
import { SiteFooter } from './site-footer.tsx';
import { SiteHeader } from './site-header.tsx';

export interface SiteShellProps {
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Router-agnostic top-level documentation shell composing header, main landmark, footer, and Pagefind search dialog.
 */
export function SiteShell({ children, className }: SiteShellProps): ReactElement {
  const config = useQuireConfig();
  const messages = useQuireMessages();
  const [searchOpen, setSearchOpen] = useState(false);
  const searchEnabled = config.search?.provider !== 'none';

  useEffect(() => {
    if (!searchEnabled || typeof window === 'undefined') {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [searchEnabled]);

  return (
    <div
      className={cn(
        'flex min-h-dvh flex-col overflow-x-clip bg-background text-foreground',
        className,
      )}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:border focus:border-border focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground"
      >
        {messages.skipToContent}
      </a>
      <SiteHeader
        onOpenSearch={() => {
          setSearchOpen(true);
        }}
      />
      <main id="main-content" className="flex flex-1 flex-col">
        {children}
      </main>
      <SiteFooter />
      {searchEnabled ? <SearchDialog open={searchOpen} onOpenChange={setSearchOpen} /> : null}
    </div>
  );
}
