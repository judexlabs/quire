import type { MarkdownComponentRenderer } from '@judexlabs/quire/core';
import type { AdapterMatrixEntry } from './data-types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readPackageVersion(data: Readonly<Record<string, unknown>>, pkgKey: string): string {
  const versions = data['versions'];
  if (isRecord(versions) && Object.hasOwn(versions, pkgKey)) {
    const candidate = versions[pkgKey];
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  const fallback = data['quireVersion'];
  return typeof fallback === 'string' && fallback.trim().length > 0 ? fallback.trim() : '0.0.0';
}

function isAdapterMatrixEntry(value: unknown): value is AdapterMatrixEntry {
  return (
    isRecord(value) &&
    typeof value['pkg'] === 'string' &&
    typeof value['version'] === 'string' &&
    typeof value['runtimeEn'] === 'string' &&
    typeof value['runtimeZh'] === 'string' &&
    typeof value['staticOutDir'] === 'string' &&
    typeof value['liveNegotiationEn'] === 'string' &&
    typeof value['liveNegotiationZh'] === 'string'
  );
}

function renderQuireVersion(
  props: Readonly<Record<string, unknown>>,
  _childrenMarkdown: string,
  context: { readonly data: Readonly<Record<string, unknown>> },
): string {
  const pkgKey =
    typeof props['pkg'] === 'string' && props['pkg'].trim().length > 0
      ? props['pkg'].trim()
      : 'quire';
  const version = readPackageVersion(context.data, pkgKey);
  return `\`v${version}\``;
}

function renderAdapterMatrix(
  props: Readonly<Record<string, unknown>>,
  _childrenMarkdown: string,
  context: { readonly data: Readonly<Record<string, unknown>>; readonly locale: string },
): string {
  const requestedLocale = typeof props['locale'] === 'string' ? props['locale'] : context.locale;
  const isZh = requestedLocale === 'zh-cn';
  const rawAdapters = context.data['adapters'];
  const adapters = Array.isArray(rawAdapters) ? rawAdapters.filter(isAdapterMatrixEntry) : [];

  const header = isZh
    ? [
        '| 适配器入口 | 版本 | 运行时 / 预设 | 静态产物目录 | `Accept: text/markdown` 实时协商 |',
        '| --- | --- | --- | --- | --- |',
      ]
    : [
        '| Adapter Entrypoint | Version | Runtime / Preset | Static Output Dir | Live `Accept: text/markdown` |',
        '| --- | --- | --- | --- | --- |',
      ];

  const rows = adapters.map((adapter) => {
    const runtime = isZh ? adapter.runtimeZh : adapter.runtimeEn;
    const negotiation = isZh ? adapter.liveNegotiationZh : adapter.liveNegotiationEn;
    return `| \`${adapter.pkg}\` | \`v${adapter.version}\` | ${runtime} | \`${adapter.staticOutDir}\` | ${negotiation} |`;
  });

  return [...header, ...rows].join('\n');
}

export const markdownRenderers: Readonly<Record<string, MarkdownComponentRenderer>> = {
  QuireVersion: renderQuireVersion,
  AdapterMatrix: renderAdapterMatrix,
};
