import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const DOCS_DIR = path.resolve(THIS_DIR, '..');
const REPO_ROOT = path.resolve(DOCS_DIR, '../..');
const CLI_PATH = path.join(REPO_ROOT, 'packages/quire/dist/cli.js');
const WRANGLER_BIN = path.join(DOCS_DIR, 'node_modules/wrangler/bin/wrangler.js');
const DIST_CLIENT_DIR = path.join(DOCS_DIR, 'dist/client');

const DOC_SLUGS = [
  'index',
  'getting-started',
  'configuration',
  'mdx-and-ai',
  'theming-and-rubric',
  'server-and-adapters',
  'plugins-and-presets',
  'cli-and-check',
] as const;

const RAW_JSX_PATTERN =
  /<\/?(?:QuireVersion|AdapterMatrix|Aside|Callout|Badge|Card|CardGrid|Steps|Tabs|TabItem)\b/;
const ANSI_PATTERN = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

function stripMarkdownCode(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, '')
    .replace(/~~~[\s\S]*?~~~/g, '')
    .replace(/`[^`\n]*`/g, '');
}

async function findFreePort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

async function runCli(
  cwd: string,
  args: readonly string[],
): Promise<{ code: number; stdout: string; stderr: string }> {
  return await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI_PATH, ...args], {
      cwd,
      env: { ...process.env, NODE_ENV: 'production', NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

function createLineWaiter(child: ChildProcess): {
  waitFor(pattern: RegExp): Promise<RegExpExecArray>;
} {
  let stdoutBuf = '';
  let stderrBuf = '';
  const listeners = new Set<(text: string) => void>();

  child.stdout?.on('data', (chunk: Buffer) => {
    stdoutBuf += chunk.toString('utf8').replace(ANSI_PATTERN, '');
    for (const listener of listeners) {
      listener(`${stdoutBuf}\n${stderrBuf}`);
    }
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    stderrBuf += chunk.toString('utf8').replace(ANSI_PATTERN, '');
    for (const listener of listeners) {
      listener(`${stdoutBuf}\n${stderrBuf}`);
    }
  });

  return {
    async waitFor(pattern: RegExp): Promise<RegExpExecArray> {
      const combined = `${stdoutBuf}\n${stderrBuf}`;
      const existing = pattern.exec(combined);
      if (existing !== null) {
        return existing;
      }
      if (child.exitCode !== null) {
        throw new Error(
          `Process exited with code ${child.exitCode} before matching ${pattern}\n${combined}`,
        );
      }
      return await new Promise<RegExpExecArray>((resolve, reject) => {
        const onText = (full: string): void => {
          const match = pattern.exec(full);
          if (match !== null) {
            cleanup();
            resolve(match);
          }
        };
        const onExit = (code: number | null): void => {
          cleanup();
          reject(
            new Error(
              `Process exited with code ${code ?? 'null'} before matching ${pattern}\n${stdoutBuf}\n${stderrBuf}`,
            ),
          );
        };
        const onError = (error: Error): void => {
          cleanup();
          reject(error);
        };
        const cleanup = (): void => {
          listeners.delete(onText);
          child.off('exit', onExit);
          child.off('error', onError);
        };
        listeners.add(onText);
        child.once('exit', onExit);
        child.once('error', onError);
      });
    },
  };
}

async function stopProcess(child: ChildProcess | undefined): Promise<void> {
  if (!child || child.exitCode !== null) {
    return;
  }
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
    }, 5_000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

function assertSecurityHeaders(headers: Headers): void {
  expect(headers.get('x-content-type-options')).toBe('nosniff');
  expect(headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  expect(headers.get('x-frame-options')).toBe('DENY');
}

describe('Quire dogfooded docs portal (@judexlabs/quire-docs)', () => {
  let child: ChildProcess | undefined;
  let baseUrl = '';
  let buildOk = false;

  beforeAll(async () => {
    const buildRes = await runCli(DOCS_DIR, ['build']);
    expect(buildRes.code, `${buildRes.stdout}\n${buildRes.stderr}`).toBe(0);
    buildOk = true;
  });

  beforeAll(async () => {
    const port = await findFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    child = spawn(
      process.execPath,
      [
        WRANGLER_BIN,
        'dev',
        '--local',
        '--ip',
        '127.0.0.1',
        '--port',
        String(port),
        '--show-interactive-dev-session=false',
      ],
      {
        cwd: DOCS_DIR,
        env: { ...process.env, NO_COLOR: '1', CI: '1' },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    const waiter = createLineWaiter(child);
    await waiter.waitFor(/Ready on http:\/\/127\.0\.0\.1:\d+/i);
  });

  afterAll(async () => {
    await stopProcess(child);
  });

  it('passes quire check across source, built artifacts, i18n parity, hygiene, and wrangler.jsonc', async () => {
    expect(buildOk).toBe(true);
    const checkRes = await runCli(DOCS_DIR, ['check']);
    expect(checkRes.code, `${checkRes.stdout}\n${checkRes.stderr}`).toBe(0);
  });

  it('emits all 16 clean Markdown mirrors, per-locale llms files, hreflang sitemap, 404.html, assets, and Pagefind index', async () => {
    expect(existsSync(path.join(DIST_CLIENT_DIR, '404.html'))).toBe(true);
    expect(existsSync(path.join(DIST_CLIENT_DIR, '404/index.html'))).toBe(false);

    for (const asset of ['favicon.svg', 'apple-touch-icon.png', 'icon-512.png', 'og-image.png']) {
      expect(existsSync(path.join(DIST_CLIENT_DIR, asset)), `missing asset ${asset}`).toBe(true);
    }

    for (const localePrefix of ['docs', 'zh-cn/docs']) {
      for (const slug of DOC_SLUGS) {
        const rel = `${localePrefix}/${slug}.md`;
        const mirrorPath = path.join(DIST_CLIENT_DIR, rel);
        expect(existsSync(mirrorPath), `missing mirror ${rel}`).toBe(true);
        const content = await readFile(mirrorPath, 'utf8');
        const stripped = stripMarkdownCode(content);
        expect(RAW_JSX_PATTERN.test(stripped), `raw JSX leaked in ${rel}`).toBe(false);
      }

      const adaptersMirror = await readFile(
        path.join(DIST_CLIENT_DIR, `${localePrefix}/server-and-adapters.md`),
        'utf8',
      );
      expect(adaptersMirror).toContain('@judexlabs/quire/adapters/cloudflare');
      expect(adaptersMirror).toContain('@judexlabs/quire/adapters/netlify');

      const indexMirror = await readFile(
        path.join(DIST_CLIENT_DIR, `${localePrefix}/index.md`),
        'utf8',
      );
      expect(indexMirror).toContain('v0.1.0');
    }

    for (const llmsFile of ['llms.txt', 'llms-full.txt', 'zh-cn/llms.txt', 'zh-cn/llms-full.txt']) {
      const content = await readFile(path.join(DIST_CLIENT_DIR, llmsFile), 'utf8');
      expect(content.length).toBeGreaterThan(100);
      expect(RAW_JSX_PATTERN.test(stripMarkdownCode(content)), `raw JSX in ${llmsFile}`).toBe(
        false,
      );
    }

    const sitemap = await readFile(path.join(DIST_CLIENT_DIR, 'sitemap.xml'), 'utf8');
    expect(sitemap).toContain('https://quire.judexlabs.com/docs');
    expect(sitemap).toContain('https://quire.judexlabs.com/zh-cn/docs');
    expect(sitemap).toContain('hreflang="en"');
    expect(sitemap).toContain('hreflang="zh-CN"');
    expect(sitemap).toContain('hreflang="x-default"');

    const pagefindJs = path.join(DIST_CLIENT_DIR, 'pagefind/pagefind.js');
    expect(existsSync(pagefindJs)).toBe(true);
    const pagefindEntry = JSON.parse(
      await readFile(path.join(DIST_CLIENT_DIR, 'pagefind/pagefind-entry.json'), 'utf8'),
    ) as { languages: Record<string, { page_count: number }> };
    const totalPages = Object.values(pagefindEntry.languages).reduce(
      (sum, entry) => sum + entry.page_count,
      0,
    );
    expect(totalPages).toBeGreaterThanOrEqual(16);

    const assetsDir = await readdir(path.join(DIST_CLIENT_DIR, 'assets'));
    expect(assetsDir.some((name) => name.endsWith('.woff2'))).toBe(true);
  });

  it('serves live bilingual HTML, Accept: text/markdown negotiation, redirects, and read-only /mcp via wrangler dev --local', async () => {
    const homeEn = await fetch(`${baseUrl}/`, { headers: { accept: 'text/html' } });
    expect(homeEn.status).toBe(200);
    expect(homeEn.headers.get('content-type')).toContain('text/html');
    const homeEnHtml = await homeEn.text();
    expect(homeEnHtml).toContain('Quire');
    expect(homeEnHtml).toContain('0.1.0');
    expect(homeEnHtml).toContain('data-slot="judex-header-brand"');
    expect(homeEnHtml).toContain('data-slot="judex-footer"');
    expect(homeEnHtml).toContain('rel="canonical"');
    expect(homeEnHtml).toContain('href="https://quire.judexlabs.com/"');
    expect(homeEnHtml).toContain('hrefLang="zh-CN"');
    expect(homeEnHtml).toContain('hrefLang="x-default"');
    expect(homeEnHtml).toContain('property="og:image"');
    expect(homeEnHtml).toContain('application/ld+json');
    expect(homeEnHtml).toContain('SoftwareApplication');

    const homeZh = await fetch(`${baseUrl}/zh-cn`, { headers: { accept: 'text/html' } });
    expect(homeZh.status).toBe(200);
    expect(homeZh.headers.get('content-type')).toContain('text/html');
    const homeZhHtml = await homeZh.text();
    expect(homeZhHtml).toContain('文档');
    expect(homeZhHtml).toContain('<title>Quire — 极简 AI 原生文档引擎</title>');
    expect(homeZhHtml).toContain('https://quire.judexlabs.com/zh-cn');

    const docsEnHtml = await fetch(`${baseUrl}/docs`, { headers: { accept: 'text/html' } });
    expect(docsEnHtml.status).toBe(200);
    expect(docsEnHtml.headers.get('content-type')).toContain('text/html');
    assertSecurityHeaders(docsEnHtml.headers);
    const docsEnHtmlText = await docsEnHtml.text();
    expect(docsEnHtmlText).toContain('rel="canonical"');
    expect(docsEnHtmlText).toContain('https://quire.judexlabs.com/docs');
    expect(docsEnHtmlText).toContain('rubric-heading-anchor');
    expect(docsEnHtmlText).toContain('application/ld+json');
    expect(docsEnHtmlText).not.toContain('quire-heading-anchor');

    const docsZhHtml = await fetch(`${baseUrl}/zh-cn/docs`, { headers: { accept: 'text/html' } });
    expect(docsZhHtml.status).toBe(200);
    const docsZhHtmlText = await docsZhHtml.text();
    expect(docsZhHtmlText).toContain('本页目录');
    expect(docsZhHtmlText).toContain('在 GitHub 上编辑此页');
    expect(docsZhHtmlText).toContain('https://github.com/judexlabs/quire/blob/release/apps/docs/');

    const docsEnMd = await fetch(`${baseUrl}/docs`, { headers: { accept: 'text/markdown' } });
    expect(docsEnMd.status).toBe(200);
    expect(docsEnMd.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(docsEnMd.headers.get('vary')).toContain('Accept');
    assertSecurityHeaders(docsEnMd.headers);
    const docsEnMdText = await docsEnMd.text();
    expect(docsEnMdText).toContain('v0.1.0');
    expect(RAW_JSX_PATTERN.test(stripMarkdownCode(docsEnMdText))).toBe(false);

    const docsZhMd = await fetch(`${baseUrl}/zh-cn/docs`, {
      headers: { accept: 'text/markdown' },
    });
    expect(docsZhMd.status).toBe(200);
    expect(docsZhMd.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(docsZhMd.headers.get('vary')).toContain('Accept');
    assertSecurityHeaders(docsZhMd.headers);
    const docsZhMdText = await docsZhMd.text();
    expect(docsZhMdText).toContain('v0.1.0');
    expect(RAW_JSX_PATTERN.test(stripMarkdownCode(docsZhMdText))).toBe(false);

    const adaptersMd = await fetch(`${baseUrl}/docs/server-and-adapters`, {
      headers: { accept: 'text/markdown' },
    });
    expect(adaptersMd.status).toBe(200);
    expect(adaptersMd.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    const adaptersMdText = await adaptersMd.text();
    expect(adaptersMdText).toContain('@judexlabs/quire/adapters/cloudflare');
    expect(RAW_JSX_PATTERN.test(stripMarkdownCode(adaptersMdText))).toBe(false);

    const slashRes = await fetch(`${baseUrl}/docs/`, { redirect: 'manual' });
    expect(slashRes.status).toBe(301);
    expect(slashRes.headers.get('location')).toBe('/docs');
    assertSecurityHeaders(slashRes.headers);

    const toolsRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(toolsRes.status).toBe(200);
    const toolsJson = (await toolsRes.json()) as {
      result: { tools: readonly { name: string }[] };
    };
    expect(toolsJson.result.tools.map((t) => t.name)).toEqual([
      'list_pages',
      'read_page',
      'search_docs',
    ]);

    const listRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'list_pages', arguments: {} },
      }),
    });
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      result: { content: readonly { text: string }[] };
    };
    const pages = JSON.parse(listJson.result.content[0]?.text ?? '[]') as readonly {
      locale: string;
      url: string;
    }[];
    expect(pages).toHaveLength(16);
    expect(pages.filter((page) => page.locale === 'en')).toHaveLength(8);
    expect(pages.filter((page) => page.locale === 'zh-cn')).toHaveLength(8);

    const readEnRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'read_page', arguments: { path: '/docs/server-and-adapters' } },
      }),
    });
    expect(readEnRes.status).toBe(200);
    const readEnJson = (await readEnRes.json()) as {
      result: { content: readonly { text: string }[] };
    };
    const readEnText = readEnJson.result.content[0]?.text ?? '';
    expect(readEnText).toContain('@judexlabs/quire/adapters/cloudflare');
    expect(RAW_JSX_PATTERN.test(stripMarkdownCode(readEnText))).toBe(false);

    const readZhRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'read_page', arguments: { path: '/zh-cn/docs/server-and-adapters' } },
      }),
    });
    expect(readZhRes.status).toBe(200);
    const readZhJson = (await readZhRes.json()) as {
      result: { content: readonly { text: string }[] };
    };
    const readZhText = readZhJson.result.content[0]?.text ?? '';
    expect(readZhText).toContain('Cloudflare Workers');
    expect(RAW_JSX_PATTERN.test(stripMarkdownCode(readZhText))).toBe(false);

    const llmsRes = await fetch(`${baseUrl}/llms.txt`);
    expect(llmsRes.status).toBe(200);
    expect(await llmsRes.text()).toContain('Quire');

    const pagefindRes = await fetch(`${baseUrl}/pagefind/pagefind.js`);
    expect(pagefindRes.status).toBe(200);
  });
});
