import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { close as closePagefind, createIndex } from 'pagefind';

export interface BuildPagefindIndexOptions {
  readonly pruneUnusedUi?: boolean;
}

export interface BuildPagefindIndexResult {
  readonly pageCount: number;
  readonly writtenFiles: number;
}

const UNUSED_UI_FILE_PATTERN =
  /^(?:pagefind-ui\..+|pagefind-modular-ui\..+|pagefind-component-ui\..+|pagefind-highlight\.js)$/;

async function countAndPruneFiles(dir: string, pruneUnusedUi: boolean): Promise<number> {
  let entries: import('node:fs').Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return 0;
    }
    throw error;
  }

  let kept = 0;
  for (const entry of entries) {
    const absPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      kept += await countAndPruneFiles(absPath, pruneUnusedUi);
      continue;
    }
    if (!entry.isFile()) {
      continue;
    }
    if (pruneUnusedUi && UNUSED_UI_FILE_PATTERN.test(entry.name)) {
      await rm(absPath, { force: true });
      continue;
    }
    kept += 1;
  }
  return kept;
}

/**
 * Indexes static HTML in `staticDir` with Pagefind into `<staticDir>/pagefind`,
 * pruning unused bundled UI assets by default.
 */
export async function buildPagefindIndex(
  staticDir: string,
  options?: BuildPagefindIndexOptions,
): Promise<BuildPagefindIndexResult> {
  const resolvedStaticDir = path.resolve(staticDir);
  const pagefindDir = path.join(resolvedStaticDir, 'pagefind');
  const pruneUnusedUi = options?.pruneUnusedUi ?? true;

  const created = await createIndex();
  if (created.errors.length > 0 || created.index === undefined) {
    await closePagefind();
    throw new Error(
      `Failed to initialize Pagefind index: ${created.errors.join('; ') || 'index was undefined'}`,
    );
  }

  const index = created.index;
  let pageCount = 0;
  try {
    const added = await index.addDirectory({ path: resolvedStaticDir });
    if (added.errors.length > 0) {
      throw new Error(`Pagefind failed to index ${resolvedStaticDir}: ${added.errors.join('; ')}`);
    }
    pageCount = added.page_count;

    const written = await index.writeFiles({ outputPath: pagefindDir });
    if (written.errors.length > 0) {
      throw new Error(`Pagefind failed to write ${pagefindDir}: ${written.errors.join('; ')}`);
    }
  } finally {
    try {
      await index.deleteIndex();
    } finally {
      await closePagefind();
    }
  }

  const writtenFiles = await countAndPruneFiles(pagefindDir, pruneUnusedUi);
  return { pageCount, writtenFiles };
}
