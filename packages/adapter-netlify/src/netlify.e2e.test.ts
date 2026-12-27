import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, '../../..');
const CLI_PATH = path.join(REPO_ROOT, 'packages/quire/dist/cli.js');
const FIXTURE_DIR = path.join(REPO_ROOT, 'examples/l2-server-hybrid');

async function runCli(
  cwd: string,
  args: readonly string[],
  envExtra: Record<string, string>,
): Promise<{ code: number; stdout: string; stderr: string }> {
  return await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI_PATH, ...args], {
      cwd,
      env: { ...process.env, NODE_ENV: 'production', NO_COLOR: '1', ...envExtra },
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

async function findNetlifyFunctionEntry(workDir: string): Promise<string> {
  const candidates = [
    path.join(workDir, '.netlify/v1/functions'),
    path.join(workDir, '.netlify/functions-internal'),
  ];
  for (const dir of candidates) {
    if (!existsSync(dir)) {
      continue;
    }
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && /\.(?:mjs|js)$/.test(entry.name)) {
        return path.join(dir, entry.name);
      }
      if (entry.isDirectory()) {
        const nested = path.join(dir, entry.name, `${entry.name}.mjs`);
        if (existsSync(nested)) {
          return nested;
        }
        const indexMjs = path.join(dir, entry.name, 'index.mjs');
        if (existsSync(indexMjs)) {
          return indexMjs;
        }
      }
    }
  }
  throw new Error(`No Netlify function entry found under ${workDir}/.netlify/`);
}

function resolveNetlifyStaticDir(workDir: string): string {
  for (const rel of ['dist', 'dist/client', '.output/public']) {
    const candidate = path.join(workDir, rel);
    if (existsSync(path.join(candidate, 'llms.txt'))) {
      return candidate;
    }
  }
  return path.join(workDir, 'dist');
}

function assertSecurityHeaders(headers: Headers): void {
  expect(headers.get('x-content-type-options')).toBe('nosniff');
  expect(headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  expect(headers.get('x-frame-options')).toBe('DENY');
}

describe('netlifyAdapter E2E', () => {
  let workDir = '';
  let functionEntry = '';

  beforeAll(async () => {
    workDir = await mkdtemp(path.join(os.tmpdir(), 'quire-adapter-netlify-'));
    await cp(FIXTURE_DIR, workDir, {
      recursive: true,
      filter: (src) => !src.includes(`${path.sep}node_modules`),
    });
    const srcModules = path.join(FIXTURE_DIR, 'node_modules');
    const dstModules = path.join(workDir, 'node_modules');
    await mkdir(dstModules, { recursive: true });
    for (const entry of await readdir(srcModules)) {
      if (entry === '.nitro') continue;
      await symlink(path.join(srcModules, entry), path.join(dstModules, entry));
    }

    const buildRes = await runCli(workDir, ['build'], { QUIRE_ADAPTER: 'netlify' });
    expect(buildRes.code, `${buildRes.stdout}\n${buildRes.stderr}`).toBe(0);

    expect(existsSync(path.join(workDir, '.netlify/v1'))).toBe(true);
    const v1ConfigPath = path.join(workDir, '.netlify/v1/config.json');
    expect(existsSync(v1ConfigPath)).toBe(true);
    const v1Config = JSON.parse(await readFile(v1ConfigPath, 'utf8')) as {
      headers?: readonly { for: string; values: Record<string, string> }[];
    };
    expect(v1Config.headers).toEqual([
      {
        for: '/*',
        values: {
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          'Referrer-Policy': 'strict-origin-when-cross-origin',
        },
      },
    ]);

    const staticDir = resolveNetlifyStaticDir(workDir);
    for (const rel of [
      'index.html',
      'docs/index.html',
      'docs/guide/index.html',
      'docs/guide.md',
      'llms.txt',
      'llms-full.txt',
      'mcp-index.json',
      'sitemap.xml',
      'robots.txt',
      'pagefind/pagefind.js',
    ]) {
      expect(existsSync(path.join(staticDir, rel)), `expected static/${rel}`).toBe(true);
    }

    const pagefindEntry = JSON.parse(
      await readFile(path.join(staticDir, 'pagefind/pagefind-entry.json'), 'utf8'),
    ) as { languages: Record<string, { page_count: number }> };
    expect(pagefindEntry.languages['en']?.page_count).toBeGreaterThanOrEqual(2);

    functionEntry = await findNetlifyFunctionEntry(workDir);
  });

  afterAll(async () => {
    if (workDir.length > 0) {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  it('executes built Netlify function for /api/ping, Markdown negotiation, /mcp, and /docs/ 301', async () => {
    const mod = (await import(pathToFileURL(functionEntry).href)) as {
      default?: (request: Request, context?: unknown) => Promise<Response> | Response;
    };
    expect(typeof mod.default).toBe('function');
    const handler = mod.default;
    if (typeof handler !== 'function') {
      throw new Error('Missing Netlify default Web Request handler export');
    }

    const ping = await handler(new Request('https://hybrid.example.com/api/ping'));
    expect(ping.status).toBe(200);
    assertSecurityHeaders(ping.headers);
    const pingJson = (await ping.json()) as { ok: boolean; adapter: string };
    expect(pingJson.ok).toBe(true);
    expect(pingJson.adapter).toBe('netlify');

    const docsMd = await handler(
      new Request('https://hybrid.example.com/docs', {
        headers: { accept: 'text/markdown' },
      }),
    );
    expect(docsMd.status).toBe(200);
    expect(docsMd.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(docsMd.headers.get('vary')).toContain('Accept');
    assertSecurityHeaders(docsMd.headers);
    expect(await docsMd.text()).toContain('# Hybrid Docs Home');

    const guideMd = await handler(
      new Request('https://hybrid.example.com/docs/guide', {
        headers: { accept: 'text/markdown' },
      }),
    );
    expect(guideMd.status).toBe(200);
    expect(guideMd.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(await guideMd.text()).toContain('# Adapter Guide');

    const mcpList = await handler(
      new Request('https://hybrid.example.com/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      }),
    );
    expect(mcpList.status).toBe(200);
    const listJson = (await mcpList.json()) as {
      result: { tools: readonly { name: string }[] };
    };
    expect(listJson.result.tools.map((t) => t.name)).toContain('read_page');

    const mcpRead = await handler(
      new Request('https://hybrid.example.com/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: { name: 'read_page', arguments: { path: '/docs/guide' } },
        }),
      }),
    );
    expect(mcpRead.status).toBe(200);
    const readJson = (await mcpRead.json()) as {
      result: { content: readonly { text: string }[] };
    };
    expect(readJson.result.content[0]?.text).toContain('# Adapter Guide');

    const slashRes = await handler(new Request('https://hybrid.example.com/docs/'));
    expect(slashRes.status).toBe(301);
    expect(slashRes.headers.get('location')).toBe('/docs');
    assertSecurityHeaders(slashRes.headers);
  });
});
