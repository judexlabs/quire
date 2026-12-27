import type { QuireDocSlotProps, QuireSlotProps } from '@judexlabs/quire/theme';
import type { ReactElement } from 'react';

type DemoSlotOptions = {
  readonly brandTag?: string;
  readonly footerNote?: string;
  readonly [key: string]: unknown;
};

export function HeaderBrand({ slotOptions }: QuireSlotProps<DemoSlotOptions>): ReactElement {
  return (
    <span className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
      <span>Quire L1 Demo</span>
      {slotOptions.brandTag ? (
        <span className="rounded border border-border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
          {slotOptions.brandTag}
        </span>
      ) : null}
    </span>
  );
}

export function DocFooterAfter({ slotOptions }: QuireDocSlotProps<DemoSlotOptions>): ReactElement {
  return (
    <p className="mt-6 text-xs text-muted-foreground">
      {slotOptions.footerNote ?? 'Demo footer slot'}
    </p>
  );
}
