import type { MarkdownComponentRenderer } from '@judexlabs/quire/core';

function renderMetricBadge(
  props: Readonly<Record<string, unknown>>,
  _childrenMarkdown: string,
  context: { readonly data: Readonly<Record<string, unknown>> },
): string {
  const label = typeof props['label'] === 'string' ? props['label'] : 'Metric';
  const dataKey = typeof props['dataKey'] === 'string' ? props['dataKey'] : undefined;
  const rawValue =
    props['value'] ?? (dataKey !== undefined ? context.data[dataKey] : undefined) ?? 'n/a';
  const value =
    typeof rawValue === 'string' || typeof rawValue === 'number' ? String(rawValue) : 'n/a';
  return `**${label}:** ${value}`;
}

export const markdownRenderers: Readonly<Record<string, MarkdownComponentRenderer>> = {
  MetricBadge: renderMetricBadge,
};
