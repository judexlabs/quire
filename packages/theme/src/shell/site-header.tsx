'use client';

import { MenuIcon, SearchIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { QuireLink, useQuireNavigation } from '../context/navigation.tsx';
import { useQuireConfig, useQuireLocale, useQuireSlotOptions } from '../context/quire-context.tsx';
import { useQuireMessages } from '../context/use-quire-messages.ts';
import { useQuireSlots } from '../context/slots.tsx';
import { ThemeSwitcher } from '../docs/theme-switcher.tsx';
import { resolveLocalizedText } from '../lib/i18n.ts';
import { useTheme } from '../lib/theme.ts';
import { isExternalHref, stripBasePrefix, toLocalizedHref } from '../lib/url.ts';
import { cn } from '../lib/utils.ts';
import { Button } from '../ui/button.tsx';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu.tsx';
import { Kbd } from '../ui/kbd.tsx';
import { LocaleSwitcher } from './locale-switcher.tsx';

export interface SiteHeaderProps {
  readonly onOpenSearch: () => void;
  readonly className?: string;
}

function normalizePathForMatch(pathname: string): string {
  const withoutTrailing = pathname.replace(/\/+$/, '');
  return withoutTrailing.length === 0 ? '/' : withoutTrailing;
}

function isNavItemActive(
  href: string,
  rawHref: string,
  match: 'exact' | 'prefix' | undefined,
  currentPathname: string,
  base: string,
): boolean {
  if (isExternalHref(href)) {
    return false;
  }
  const current = normalizePathForMatch(stripBasePrefix(currentPathname, base));
  const target = normalizePathForMatch(href);
  const rawTarget = normalizePathForMatch(rawHref);
  if (match === 'exact' || rawTarget === '/' || target === '/') {
    return current === target;
  }
  return current === target || current.startsWith(`${target}/`);
}

/**
 * Sticky default documentation header hosting brand, nav, search trigger, locale switcher, theme switcher, and slot hooks.
 */
export function SiteHeader({ onOpenSearch, className }: SiteHeaderProps): ReactElement {
  const config = useQuireConfig();
  const locale = useQuireLocale();
  const messages = useQuireMessages();
  const slotOptions = useQuireSlotOptions();
  const slots = useQuireSlots();
  const { pathname, base } = useQuireNavigation();
  const { theme, setTheme } = useTheme();
  const navItems = config.theme?.nav ?? [];
  const searchEnabled = config.search?.provider !== 'none';
  const HeaderBrand = slots.HeaderBrand;
  const HeaderActions = slots.HeaderActions;
  const HeaderExtra = slots.HeaderExtra;
  const brandHref = config.i18n !== undefined ? toLocalizedHref('/', locale.code, config) : '/';

  const resolveNavHref = (item: (typeof navItems)[number]): string => {
    if (item.external === true || isExternalHref(item.href) || item.localize === false) {
      return item.href;
    }
    return config.i18n !== undefined ? toLocalizedHref(item.href, locale.code, config) : item.href;
  };

  return (
    <header
      data-slot="quire-header"
      data-pagefind-ignore
      className={cn(
        'sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-sm',
        className,
      )}
    >
      <div className="mx-auto flex h-14 w-full max-w-[88rem] items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2 md:gap-6">
          {navItems.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={messages.navMenu}
                    className="md:hidden"
                  />
                }
              >
                <MenuIcon className="size-4" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-auto min-w-44 md:hidden">
                {navItems.map((item) => {
                  const href = resolveNavHref(item);
                  const label = resolveLocalizedText(item.label, locale.code, locale.defaultLocale);
                  const active = isNavItemActive(href, item.href, item.match, pathname, base);
                  return (
                    <DropdownMenuItem
                      key={item.href}
                      closeOnClick
                      className={cn(active && 'bg-muted font-medium text-foreground')}
                      render={
                        <QuireLink
                          href={href}
                          target={item.external ? '_blank' : undefined}
                          aria-current={active ? 'page' : undefined}
                        />
                      }
                    >
                      {label}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          {HeaderBrand !== undefined ? (
            <HeaderBrand slotOptions={slotOptions} />
          ) : (
            <QuireLink
              href={brandHref}
              className="truncate text-sm font-semibold tracking-[-0.015em] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45"
            >
              {config.site.title}
            </QuireLink>
          )}
          {navItems.length > 0 ? (
            <nav aria-label={messages.primaryNav} className="hidden items-center gap-1 md:flex">
              {navItems.map((item) => {
                const href = resolveNavHref(item);
                const label = resolveLocalizedText(item.label, locale.code, locale.defaultLocale);
                const active = isNavItemActive(href, item.href, item.match, pathname, base);
                return (
                  <QuireLink
                    key={item.href}
                    href={href}
                    target={item.external ? '_blank' : undefined}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'inline-flex h-8 items-center rounded-md px-2.5 text-sm transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45',
                      active
                        ? 'bg-muted font-medium text-foreground'
                        : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                    )}
                  >
                    {label}
                  </QuireLink>
                );
              })}
            </nav>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {searchEnabled ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={messages.searchDocs}
              onClick={onOpenSearch}
              className="gap-2 text-muted-foreground hover:text-foreground"
            >
              <SearchIcon className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{messages.search}</span>
              <Kbd className="hidden sm:inline-flex">⌘K</Kbd>
            </Button>
          ) : null}
          <LocaleSwitcher />
          <ThemeSwitcher
            value={theme}
            onValueChange={setTheme}
            labels={{
              ariaLabel: messages.switchTheme,
              label: messages.theme,
              light: messages.themeLight,
              dark: messages.themeDark,
              system: messages.themeSystem,
            }}
          />
          {HeaderActions !== undefined ? <HeaderActions slotOptions={slotOptions} /> : null}
        </div>
      </div>
      {HeaderExtra !== undefined ? <HeaderExtra slotOptions={slotOptions} /> : null}
    </header>
  );
}
