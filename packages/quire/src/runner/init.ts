import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface QuireInitOptions {
  readonly rootDir?: string;
}

const DEFAULT_SCRIPTS: Readonly<Record<string, string>> = {
  dev: 'quire dev',
  build: 'quire build',
  preview: 'quire preview',
  check: 'quire check',
};

const STARTER_INDEX_MDX = [
  '---',
  'title: Welcome',
  'description: Getting started with your Quire documentation site.',
  'order: 1',
  '---',
  '',
  '# Welcome',
  '',
  'Edit `docs/index.mdx` to start writing documentation.',
  '',
].join('\n');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Scaffolds a minimal L0 documentation workspace (`docs/index.mdx` and `package.json` scripts)
 * without overwriting existing user files or scripts.
 */
export async function runQuireInit(options?: QuireInitOptions): Promise<void> {
  const rootDir = path.resolve(options?.rootDir ?? process.cwd());
  const docsDir = path.join(rootDir, 'docs');
  const indexMdxPath = path.join(docsDir, 'index.mdx');
  const pkgPath = path.join(rootDir, 'package.json');

  await mkdir(docsDir, { recursive: true });
  if (!existsSync(indexMdxPath)) {
    await writeFile(indexMdxPath, STARTER_INDEX_MDX, 'utf8');
    console.log('Created docs/index.mdx');
  } else {
    console.log('Skipped docs/index.mdx (already exists)');
  }

  let pkg: Record<string, unknown>;
  if (existsSync(pkgPath)) {
    const raw: unknown = JSON.parse(await readFile(pkgPath, 'utf8'));
    if (!isRecord(raw)) {
      throw new Error('Existing package.json must contain a JSON object.');
    }
    pkg = raw;
  } else {
    pkg = {
      name: path.basename(rootDir) || 'quire-docs',
      version: '0.1.0',
      private: true,
      type: 'module',
    };
  }

  const existingScripts = isRecord(pkg['scripts']) ? { ...pkg['scripts'] } : {};
  for (const [key, value] of Object.entries(DEFAULT_SCRIPTS)) {
    if (existingScripts[key] === undefined) {
      existingScripts[key] = value;
    }
  }
  pkg['scripts'] = existingScripts;

  await writeFile(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
  console.log('Updated package.json scripts');
}
