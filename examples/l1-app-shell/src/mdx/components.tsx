import { useQuireData } from '@judexlabs/quire/theme';
import type { ReactElement } from 'react';

export interface MetricBadgeProps {
  readonly label: string;
  readonly value?: string;
  readonly dataKey?: string;
}

export function MetricBadge({ label, value, dataKey }: MetricBadgeProps): ReactElement {
  const data = useQuireData<Readonly<Record<string, unknown>>>();
  const raw = value ?? (dataKey !== undefined ? data[dataKey] : undefined);
  const display = typeof raw === 'string' || typeof raw === 'number' ? String(raw) : 'n/a';

  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted px-2.5 py-1 text-xs font-medium text-foreground">
      <span className="text-muted-foreground">{`${label}:`}</span>
      <span>{display}</span>
    </span>
  );
}

export const mdxComponents = {
  MetricBadge,
};
