'use client';

import type { QuireUiMessages } from '@judexlabs/quire-core';
import { useMemo } from 'react';
import { resolveUiMessages } from '../lib/i18n.ts';
import { useQuireLocale } from './quire-context.tsx';

/**
 * Returns localized UI chrome messages for the active locale merged with any configured overrides.
 */
export function useQuireMessages(): Required<QuireUiMessages> {
  const locale = useQuireLocale();
  return useMemo(
    () => resolveUiMessages(locale.code, locale.messages),
    [locale.code, locale.messages],
  );
}
