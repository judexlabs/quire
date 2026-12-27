import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { resolveQuireConfig } from '@judexlabs/quire-core';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { generateEntryCss } from './entry-css.ts';

const tempDirs: string[] = [];

async function makeTempProject(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'quire-entry-css-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('generateEntryCss', () => {
  it('emits source(none), @source not outDir, resolved theme, plugin sources, src, docs, and user theme.css in order', async () => {
    const rootDir = await makeTempProject();
    const quireDir = path.join(rootDir, '.quire');
    await mkdir(path.join(rootDir, 'src', 'components'), { recursive: true });
    await mkdir(path.join(rootDir, 'docs'), { recursive: true });
    await mkdir(path.join(rootDir, 'plugin-ui'), { recursive: true });
    await writeFile(path.join(rootDir, 'src', 'theme.css'), ':root { --radius: 0.25rem; }\n');

    const config = await resolveQuireConfig(
      {
        site: { title: 'CSS Test' },
        theme: { css: 'src/theme.css' },
        plugins: [
          {
            name: 'test-ui-plugin',
            tailwindSources: ['plugin-ui'],
          },
        ],
      },
      rootDir,
    );

    const css = generateEntryCss(config, {
      quireDir,
      outDir: 'dist',
    });

    const tailwindImportIndex = css.indexOf('@import "tailwindcss" source(none);');
    expect(tailwindImportIndex).toBeGreaterThanOrEqual(0);
    expect(css).toContain('@source not "../dist";');

    const themeImportMatch = /@import "([^"]*theme\.css)";/.exec(css);
    expect(themeImportMatch).not.toBeNull();
    const themeImportIndex = themeImportMatch?.index ?? -1;
    expect(themeImportIndex).toBeGreaterThan(tailwindImportIndex);

    expect(css).toMatch(/@source "[^"]*(?:packages\/theme\/src|dist\/theme-src)";/);
    expect(css).toContain('@source "../plugin-ui";');
    expect(css).toContain('@source "../src";');
    expect(css).toContain('@source "../docs";');

    const userThemeImportIndex = css.indexOf('@import "../src/theme.css";');
    expect(userThemeImportIndex).toBeGreaterThan(themeImportIndex);
  });

  it('omits consumer src/ @source when src/ does not exist and respects custom outDir', async () => {
    const rootDir = await makeTempProject();
    const quireDir = path.join(rootDir, '.quire');
    await mkdir(path.join(rootDir, 'guide'), { recursive: true });

    const config = await resolveQuireConfig(
      {
        site: { title: 'No Src Test' },
        docs: { dir: 'guide' },
      },
      rootDir,
    );

    const css = generateEntryCss(config, {
      quireDir,
      outDir: 'build/out',
    });

    expect(css).toContain('@import "tailwindcss" source(none);');
    expect(css).toContain('@source not "../build/out";');
    expect(css).not.toContain('@source "../src";');
    expect(css).toContain('@source "../guide";');
    expect(css).not.toContain('theme.css";\n@import "../');
  });

  it('emits self-hosted font CSS imports by default and omits them when theme.fonts is false', async () => {
    const rootDir = await makeTempProject();
    const quireDir = path.join(rootDir, '.quire');
    await mkdir(path.join(rootDir, 'docs'), { recursive: true });

    const withFonts = await resolveQuireConfig({ site: { title: 'Fonts On' } }, rootDir);
    const cssWithFonts = generateEntryCss(withFonts, {
      quireDir,
      themePaths: {
        stylesCssPath: path.join(rootDir, 'fake-theme.css'),
        srcDir: path.join(rootDir, 'fake-theme-src'),
        fontCssPaths: [
          path.join(rootDir, 'fonts', 'inter.css'),
          path.join(rootDir, 'fonts', 'jetbrains-mono.css'),
        ],
      },
    });
    expect(cssWithFonts).toContain('@import "../fonts/inter.css";');
    expect(cssWithFonts).toContain('@import "../fonts/jetbrains-mono.css";');

    const withoutFonts = await resolveQuireConfig(
      { site: { title: 'Fonts Off' }, theme: { fonts: false } },
      rootDir,
    );
    const cssWithoutFonts = generateEntryCss(withoutFonts, {
      quireDir,
      themePaths: {
        stylesCssPath: path.join(rootDir, 'fake-theme.css'),
        srcDir: path.join(rootDir, 'fake-theme-src'),
        fontCssPaths: [
          path.join(rootDir, 'fonts', 'inter.css'),
          path.join(rootDir, 'fonts', 'jetbrains-mono.css'),
        ],
      },
    });
    expect(cssWithoutFonts).not.toContain('inter.css');
    expect(cssWithoutFonts).not.toContain('jetbrains-mono.css');
  });
});
