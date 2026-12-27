import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { resolveQuireConfig, resolveSidebar, scanDocs } from '@judexlabs/quire-core';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { generateQuireShell } from './shell-gen.ts';
import { createQuireVitePlugin } from './vite-plugin.ts';

const tempDirs: string[] = [];

async function makeTempProject(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'quire-shell-guards-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('virtual-modules root glob and dynamic page fail-closed guards', () => {
  it('excludes node_modules, .quire, and dist when docs.dir is "."', async () => {
    const rootDir = await makeTempProject();
    await writeFile(
      path.join(rootDir, 'index.mdx'),
      '---\ntitle: Root\ndescription: Root doc.\n---\n\nHello.\n',
    );

    const config = await resolveQuireConfig(
      { site: { title: 'Root Docs' }, docs: { dir: '.' } },
      rootDir,
    );
    const { docs } = await scanDocs(config);
    const sidebars = { en: resolveSidebar(docs, config, { locale: 'en' }) };

    const plugin = createQuireVitePlugin(config, { docs, sidebars });
    const singlePlugin = Array.isArray(plugin) ? plugin[0] : plugin;
    if (
      !singlePlugin ||
      typeof singlePlugin !== 'object' ||
      !('load' in singlePlugin) ||
      !('resolveId' in singlePlugin)
    ) {
      throw new Error('Expected Vite plugin with resolveId and load.');
    }

    const resolveId = singlePlugin.resolveId as (id: string) => string | null;
    const load = singlePlugin.load as (id: string) => string | null;
    const manifestCode = load(resolveId('virtual:quire/docs-manifest') ?? '') ?? '';

    expect(manifestCode).toContain(
      `import.meta.glob(${JSON.stringify(['/**/*.{md,mdx}', '!**/node_modules/**', '!**/.quire/**', '!**/dist/**'])})`,
    );
  });

  it('fails closed with QUIRE-BUILD-001 when a dynamic custom page lacks staticParams', async () => {
    const rootDir = await makeTempProject();
    await mkdir(path.join(rootDir, 'docs'), { recursive: true });
    await mkdir(path.join(rootDir, 'src', 'pages', 'blog'), { recursive: true });
    await writeFile(
      path.join(rootDir, 'docs', 'index.mdx'),
      '---\ntitle: Home\ndescription: Home.\n---\n\nHello.\n',
    );
    await writeFile(
      path.join(rootDir, 'src', 'pages', 'blog', '[slug].tsx'),
      'export default function Post() { return <article>Post</article>; }\n',
    );

    const config = await resolveQuireConfig({ site: { title: 'Dyn Test' } }, rootDir);
    const { docs } = await scanDocs(config);
    const sidebars = { en: resolveSidebar(docs, config, { locale: 'en' }) };

    await expect(generateQuireShell(config, { docs, sidebars })).rejects.toThrow(
      /QUIRE-BUILD-001[\s\S]*v0\.2\+/,
    );
  });
});
