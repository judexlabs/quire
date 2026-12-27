import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { PUBLISH_ORDER, parseReleaseTag, verifyReleaseTag } from './verify-release-tag.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDirs: string[] = [];

async function createTempRepo(
  version: string,
  changelog: string,
  overrides?: Readonly<Record<string, string>>,
  privatePackages?: readonly string[],
): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'quire-release-tag-'));
  tempDirs.push(dir);
  await writeFile(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: 'quire', version }, null, 2),
    'utf8',
  );
  await writeFile(path.join(dir, 'CHANGELOG.md'), changelog, 'utf8');
  for (const [pkgName, pkgDir] of PUBLISH_ORDER) {
    const absDir = path.join(dir, pkgDir);
    await mkdir(absDir, { recursive: true });
    await writeFile(
      path.join(absDir, 'package.json'),
      JSON.stringify(
        {
          name: pkgName,
          version: overrides?.[pkgName] ?? version,
          ...(privatePackages?.includes(pkgName) ? { private: true } : {}),
        },
        null,
        2,
      ),
      'utf8',
    );
  }
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('parseReleaseTag', () => {
  it('parses unified stable and prerelease tags for the 2 published packages', () => {
    const stable = parseReleaseTag('v0.1.0');
    expect(stable).toEqual({
      mode: 'unified',
      packages: ['@judexlabs/quire', '@judexlabs/quire-preset-judex'],
      version: '0.1.0',
      isPrerelease: false,
      distTag: 'latest',
      isLatestRelease: true,
    });
    expect(stable.packages).toHaveLength(2);

    const rc = parseReleaseTag('v0.2.0-rc.1');
    expect(rc.mode).toBe('unified');
    expect(rc.isPrerelease).toBe(true);
    expect(rc.distTag).toBe('next');
    expect(rc.isLatestRelease).toBe(false);
  });

  it('parses single-package tags and flags only stable @judexlabs/quire as latest release', () => {
    const cli = parseReleaseTag('@judexlabs/quire@0.1.0');
    expect(cli).toEqual({
      mode: 'single',
      packages: ['@judexlabs/quire'],
      version: '0.1.0',
      isPrerelease: false,
      distTag: 'latest',
      isLatestRelease: true,
    });

    const preset = parseReleaseTag('@judexlabs/quire-preset-judex@0.1.0');
    expect(preset.isLatestRelease).toBe(false);
    expect(preset.distTag).toBe('latest');
  });

  it('rejects private internal packages, malformed tags, whitespace, and invalid semver', () => {
    expect(() => parseReleaseTag('')).toThrow();
    expect(() => parseReleaseTag(' v0.1.0 ')).toThrow();
    expect(() => parseReleaseTag('0.1.0')).toThrow();
    expect(() => parseReleaseTag('v0.1')).toThrow();
    expect(() => parseReleaseTag('@judexlabs/unknown@0.1.0')).toThrow();
    expect(() => parseReleaseTag('@judexlabs/quire-core@0.1.0')).toThrow();
    expect(() => parseReleaseTag('@judexlabs/quire-theme@0.1.0')).toThrow();
    expect(() => parseReleaseTag('@judexlabs/quire-adapter-cloudflare@0.1.0')).toThrow();
    expect(() => parseReleaseTag('@judexlabs/quire@bad')).toThrow();
  });
});

describe('verifyReleaseTag', () => {
  it('validates unified v0.1.0 and single-package tags against the real repository', () => {
    const unified = verifyReleaseTag({ tag: 'v0.1.0', rootDir: REPO_ROOT });
    expect(unified.mode).toBe('unified');
    expect(unified.packages).toEqual(['@judexlabs/quire', '@judexlabs/quire-preset-judex']);
    expect(unified.releaseNotes).toContain('## [0.1.0]');

    const single = verifyReleaseTag({ tag: '@judexlabs/quire@0.1.0', rootDir: REPO_ROOT });
    expect(single.isLatestRelease).toBe(true);
    expect(single.releaseNotes).toContain('## [0.1.0]');

    const preset = verifyReleaseTag({
      tag: '@judexlabs/quire-preset-judex@0.1.0',
      rootDir: REPO_ROOT,
    });
    expect(preset.isLatestRelease).toBe(false);
  });

  it('fails on version mismatch, private package flag, missing changelog, or empty changelog', async () => {
    const mismatchedDir = await createTempRepo(
      '0.1.0',
      '# Changelog\n\n## [0.1.0] - 2026-12-27\n\n- Initial release.\n',
      { '@judexlabs/quire-preset-judex': '0.1.1' },
    );
    expect(() => verifyReleaseTag({ tag: 'v0.1.0', rootDir: mismatchedDir })).toThrow(
      /preset-judex/,
    );

    const privateDir = await createTempRepo(
      '0.1.0',
      '# Changelog\n\n## [0.1.0] - 2026-12-27\n\n- Initial release.\n',
      undefined,
      ['@judexlabs/quire-preset-judex'],
    );
    expect(() => verifyReleaseTag({ tag: 'v0.1.0', rootDir: privateDir })).toThrow(/private/);

    const missingNotesDir = await createTempRepo('0.1.0', '# Changelog\n');
    expect(() => verifyReleaseTag({ tag: 'v0.1.0', rootDir: missingNotesDir })).toThrow(
      /Missing "## \[0\.1\.0\]"/,
    );

    const emptyNotesDir = await createTempRepo(
      '0.1.0',
      '# Changelog\n\n## [0.1.0] - 2026-12-27\n\n## [0.0.1]\n\n- Old.\n',
    );
    expect(() => verifyReleaseTag({ tag: 'v0.1.0', rootDir: emptyNotesDir })).toThrow(/is empty/);
  });
});
