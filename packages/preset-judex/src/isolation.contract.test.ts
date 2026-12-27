import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vite-plus/test';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const PACKAGES_DIR = path.resolve(TEST_DIR, '../..');

const FORBIDDEN_MARKERS: readonly { readonly label: string; readonly token: string }[] = [
  { label: 'org domain', token: ['judexlabs', 'com'].join('.') },
  { label: 'ecosystem switcher', token: ['Ecosystem', 'Switcher'].join('') },
  { label: 'brand spec id', token: ['06', 'B'].join('') },
  { label: 'private inquest repo', token: ['inquest', 'private'].join('-') },
  { label: 'internal control plane', token: ['cur', 'ia'].join('') },
  { label: 'internal identity domain', token: ['id', 'judexlabs', 'com'].join('.') },
];

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.css',
  '.json',
  '.md',
  '.html',
  '.svg',
]);

function listNeutralPackages(): string[] {
  const entries = readdirSync(PACKAGES_DIR, { withFileTypes: true });
  return entries
    .filter(
      (entry) =>
        entry.isDirectory() &&
        (entry.name === 'core' ||
          entry.name === 'theme' ||
          entry.name === 'quire' ||
          entry.name.startsWith('adapter-')),
    )
    .map((entry) => entry.name)
    .sort();
}

function collectFilesRecursive(dirPath: string, out: string[]): void {
  if (!existsSync(dirPath)) {
    return;
  }
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(fullPath, out);
      continue;
    }
    if (!entry.isFile()) {
      continue;
    }
    if (/\.test\.[cm]?[jt]sx?$/.test(entry.name)) {
      continue;
    }
    if (TEXT_EXTENSIONS.has(path.extname(entry.name))) {
      out.push(fullPath);
    }
  }
}

describe('Zero-leak boundary contract', () => {
  it('verifies core, theme, quire, and adapter-* contain zero org-specific markers in src/ and dist/', () => {
    const packages = listNeutralPackages();
    expect(packages).toContain('core');
    expect(packages).toContain('theme');
    expect(packages).toContain('quire');
    expect(packages.some((name) => name.startsWith('adapter-'))).toBe(true);

    const violations: string[] = [];

    for (const pkgName of packages) {
      const pkgDir = path.join(PACKAGES_DIR, pkgName);
      const files: string[] = [];
      collectFilesRecursive(path.join(pkgDir, 'src'), files);
      collectFilesRecursive(path.join(pkgDir, 'dist'), files);
      expect(files.length).toBeGreaterThan(0);

      for (const filePath of files) {
        const stat = statSync(filePath);
        if (stat.size > 2 * 1024 * 1024) {
          continue;
        }
        const content = readFileSync(filePath, 'utf8');
        const relPath = path.relative(PACKAGES_DIR, filePath).split(path.sep).join('/');

        for (const marker of FORBIDDEN_MARKERS) {
          if (content.includes(marker.token)) {
            violations.push(`${relPath}: contains forbidden ${marker.label}`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('keeps packages/theme/components.json as the sole allowed Rubric registry reference', () => {
    const componentsJsonPath = path.join(PACKAGES_DIR, 'theme', 'components.json');
    expect(existsSync(componentsJsonPath)).toBe(true);
    const parsed = JSON.parse(readFileSync(componentsJsonPath, 'utf8')) as {
      registries?: Record<string, string>;
    };
    const expectedRegistry = `https://rubric.${['judexlabs', 'com'].join('.')}/r/{name}.json`;
    expect(parsed.registries?.['@rubric']).toBe(expectedRegistry);
  });
});
