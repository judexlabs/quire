import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { resolveQuireConfig } from '@judexlabs/quire-core';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { vercelAdapter } from './index.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('vercelAdapter markdown negotiation route', () => {
  it('derives subpath-aware src lookahead from site.base and avoids matching q=0', async () => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), 'quire-vercel-route-'));
    tempDirs.push(rootDir);

    const outputDir = path.join(rootDir, '.vercel', 'output');
    await mkdir(outputDir, { recursive: true });
    const configPath = path.join(outputDir, 'config.json');
    await writeFile(
      configPath,
      JSON.stringify({ version: 3, routes: [{ handle: 'filesystem' }] }),
      'utf8',
    );

    const adapter = vercelAdapter();
    const resolved = await resolveQuireConfig(
      {
        site: { title: 'Subpath Vercel', base: '/quire-demo/' },
        output: 'server',
        adapter,
        server: { markdownNegotiation: true },
      },
      rootDir,
    );

    await adapter.afterBuild?.({
      rootDir,
      outDir: path.join(outputDir, 'static'),
      config: resolved,
    });

    const parsed = JSON.parse(await readFile(configPath, 'utf8')) as {
      routes: readonly {
        handle?: string;
        src?: string;
        dest?: string;
        has?: readonly { type: string; key: string; value: string }[];
      }[];
    };
    const mdRoute = parsed.routes[0];
    expect(mdRoute?.dest).toBe('/__server');
    const srcRe = new RegExp(mdRoute?.src ?? '');
    expect(srcRe.test('/quire-demo')).toBe(true);
    expect(srcRe.test('/quire-demo/docs/guide')).toBe(true);
    expect(srcRe.test('/quire-demo/assets/app.js')).toBe(false);
    expect(srcRe.test('/quire-demo/pagefind/pagefind.js')).toBe(false);
    expect(srcRe.test('/quire-demo/_vercel/insights')).toBe(false);
    expect(srcRe.test('/quire-demo-other/docs')).toBe(false);

    const acceptRe = new RegExp(mdRoute?.has?.[0]?.value ?? '', 'i');
    expect(acceptRe.test('text/markdown')).toBe(true);
    expect(acceptRe.test('text/html, text/markdown;q=0.9')).toBe(true);
    expect(acceptRe.test('text/markdown; q=0.01')).toBe(true);
    expect(acceptRe.test('text/markdown;q=0')).toBe(false);
    expect(acceptRe.test('text/markdown; q=0.0')).toBe(false);
    expect(acceptRe.test('text/markdown; q=0.')).toBe(false);
    expect(acceptRe.test('text/markdown; charset=utf-8; q=0.000')).toBe(false);
    expect(acceptRe.test('text/markdown; q=0, text/markdown; q=1')).toBe(true);
    expect(acceptRe.test('text/html, */*')).toBe(false);

    expect(mdRoute?.has?.[0]?.value).not.toContain('(?:\\s*;');
    expect(acceptRe.test(`text/markdown${';a '.repeat(30)};q=0`)).toBe(false);
  });
});
