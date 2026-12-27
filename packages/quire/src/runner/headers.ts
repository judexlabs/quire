import type { ResolvedQuireConfig } from '@judexlabs/quire-core';

interface HeaderBlock {
  readonly route: string;
  readonly entries: Array<{ readonly key: string; readonly raw: string }>;
  readonly comments: string[];
}

function parseHeadersDocument(source: string): HeaderBlock[] {
  const blocks: HeaderBlock[] = [];
  let current: HeaderBlock | undefined;
  let pendingComments: string[] = [];

  for (const rawLine of source.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) {
      continue;
    }
    if (trimmed.startsWith('#')) {
      pendingComments.push(rawLine);
      continue;
    }
    const isIndented = rawLine.startsWith(' ') || rawLine.startsWith('\t');
    if (!isIndented) {
      current = {
        route: trimmed,
        entries: [],
        comments: pendingComments,
      };
      pendingComments = [];
      blocks.push(current);
      continue;
    }
    if (current !== undefined) {
      const colonIndex = trimmed.indexOf(':');
      const headerName =
        colonIndex >= 0 ? trimmed.slice(0, colonIndex).trim().toLowerCase() : trimmed.toLowerCase();
      current.entries.push({ key: headerName, raw: trimmed });
    }
  }

  return blocks;
}

function formatHeaderBlocks(blocks: readonly HeaderBlock[]): string {
  const rendered: string[] = [];
  for (const block of blocks) {
    const lines: string[] = [...block.comments, block.route];
    for (const entry of block.entries) {
      lines.push(`  ${entry.raw}`);
    }
    rendered.push(lines.join('\n'));
  }
  return rendered.length > 0 ? `${rendered.join('\n\n')}\n` : '';
}

/**
 * Generates Quire's baseline `_headers` security and immutable-asset rules.
 */
export function buildStaticHeadersFile(config: ResolvedQuireConfig): string {
  const assetsPattern = config.site.base === '/' ? '/assets/*' : `${config.site.base}assets/*`;
  return [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  X-Frame-Options: DENY',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '',
    assetsPattern,
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
  ].join('\n');
}

/**
 * Merges Quire's generated `_headers` baseline into an existing user `_headers`
 * document without overwriting custom route blocks or user-defined header values.
 */
export function mergeHeadersContent(existing: string | undefined, generated: string): string {
  if (existing === undefined || existing.trim().length === 0) {
    return generated;
  }
  const merged = parseHeadersDocument(existing);
  const byRoute = new Map(merged.map((block) => [block.route, block]));
  const baseline = parseHeadersDocument(generated);

  for (const baseBlock of baseline) {
    const target = byRoute.get(baseBlock.route);
    if (target === undefined) {
      merged.push(baseBlock);
      byRoute.set(baseBlock.route, baseBlock);
      continue;
    }
    const existingKeys = new Set(target.entries.map((entry) => entry.key));
    for (const entry of baseBlock.entries) {
      if (!existingKeys.has(entry.key)) {
        target.entries.push(entry);
        existingKeys.add(entry.key);
      }
    }
  }

  return formatHeaderBlocks(merged);
}
