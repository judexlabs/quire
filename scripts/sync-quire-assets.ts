import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, '..');
const QUIRE_DIST_DIR = path.join(REPO_ROOT, 'packages', 'quire', 'dist');
const THEME_SRC_DIR = path.join(REPO_ROOT, 'packages', 'theme', 'src');
const NETLIFY_ENTRY_SRC = path.join(
  REPO_ROOT,
  'packages',
  'adapter-netlify',
  'runtime',
  'netlify-entry.mjs',
);

const TEST_FILE_RE = /\.(?:test|spec)\.[cm]?[jt]sx?$/i;

function cleanQuireDist(): void {
  rmSync(QUIRE_DIST_DIR, { recursive: true, force: true });
}

function syncQuireAssets(): void {
  const stylesOutDir = path.join(QUIRE_DIST_DIR, 'styles');
  mkdirSync(stylesOutDir, { recursive: true });
  copyFileSync(
    path.join(THEME_SRC_DIR, 'styles', 'theme.css'),
    path.join(stylesOutDir, 'theme.css'),
  );
  copyFileSync(
    path.join(THEME_SRC_DIR, 'styles', 'fonts.css'),
    path.join(stylesOutDir, 'fonts.css'),
  );

  const themeSrcOutDir = path.join(QUIRE_DIST_DIR, 'theme-src');
  rmSync(themeSrcOutDir, { recursive: true, force: true });
  cpSync(THEME_SRC_DIR, themeSrcOutDir, {
    recursive: true,
    filter: (srcPath) => !TEST_FILE_RE.test(path.basename(srcPath)),
  });

  const runtimeOutDir = path.join(QUIRE_DIST_DIR, 'runtime');
  mkdirSync(runtimeOutDir, { recursive: true });
  copyFileSync(NETLIFY_ENTRY_SRC, path.join(runtimeOutDir, 'netlify-entry.mjs'));

  const cliOutPath = path.join(QUIRE_DIST_DIR, 'cli.js');
  if (existsSync(cliOutPath)) {
    chmodSync(cliOutPath, 0o755);
  }
}

const args = new Set(process.argv.slice(2));
if (args.has('--clean')) {
  cleanQuireDist();
}
if (args.has('--sync')) {
  syncQuireAssets();
}
if (!args.has('--clean') && !args.has('--sync')) {
  process.stderr.write('Usage: node scripts/sync-quire-assets.ts [--clean] [--sync]\n');
  process.exitCode = 1;
}
