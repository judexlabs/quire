'use client';

import { LanguagesIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { useQuireNavigation } from '../context/navigation.tsx';
import { useQuireConfig, useQuireLocale } from '../context/quire-context.tsx';
import { useQuireMessages } from '../context/use-quire-messages.ts';
import { rewriteBaseHref, toLocalizedHref } from '../lib/url.ts';
import { Button } from '../ui/button.tsx';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu.tsx';

export interface LocaleSwitcherProps {
  readonly className?: string;
}

/**
 * Dropdown locale switcher rendered only when `i18n.locales` contains more than one locale.
 */
export function LocaleSwitcher({ className }: LocaleSwitcherProps): ReactElement | null {
  const config = useQuireConfig();
  const locale = useQuireLocale();
  const messages = useQuireMessages();
  const { pathname, navigate, base } = useQuireNavigation();

  if (!locale.isMultiLocale) {
    return null;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={messages.switchLanguage}
            className={className}
          />
        }
      >
        <LanguagesIcon className="size-4" aria-hidden="true" />
        <span className="hidden sm:inline">{locale.label}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-36">
        <DropdownMenuRadioGroup
          aria-label={messages.language}
          value={locale.code}
          onValueChange={(nextCode) => {
            if (typeof nextCode !== 'string' || nextCode === locale.code) {
              return;
            }
            const localizedPath = toLocalizedHref(pathname, nextCode, config);
            navigate(rewriteBaseHref(localizedPath, base));
          }}
        >
          {locale.locales.map((item) => (
            <DropdownMenuRadioItem key={item.code} value={item.code} closeOnClick>
              <span>{item.label}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
