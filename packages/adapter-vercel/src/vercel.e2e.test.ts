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

async function findFunctionEntry(functionsDir: string): Promise<string> {
  const entries = await readdir(functionsDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && entry.name.endsWith('.func')) {
      const vcConfigPath = path.join(functionsDir, entry.name, '.vc-config.json');
      if (existsSync(vcConfigPath)) {
        const vcConfig = JSON.parse(await readFile(vcConfigPath, 'utf8')) as {
          handler?: string;
        };
        if (vcConfig.handler) {
          return path.join(functionsDir, entry.name, vcConfig.handler);
        }
      }
      const fallback = path.join(functionsDir, entry.name, 'index.mjs');
      if (existsSync(fallback)) {
        return fallback;
      }
    }
  }
  throw new Error(`No Vercel .func handler found under ${functionsDir}`);
}

async function invokeVercelHandler(
  handler: (req: Request) => Promise<Response> | Response,
  urlPath: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
): Promise<Response> {
  return await handler(new Request(`http://127.0.0.1${urlPath}`, init));
}

function assertSecurityHeaders(headers: Headers): void {
  expect(headers.get('x-content-type-options')).toBe('nosniff');
  expect(headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  expect(headers.get('x-frame-options')).toBe('DENY');
}

describe('vercelAdapter E2E', () => {
  let workDir = '';
  let functionEntry = '';

  beforeAll(async () => {
    workDir = await mkdtemp(path.join(os.tmpdir(), 'quire-adapter-vercel-'));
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

    const buildRes = await runCli(workDir, ['build'], { QUIRE_ADAPTER: 'vercel' });
    expect(buildRes.code, `${buildRes.stdout}\n${buildRes.stderr}`).toBe(0);

    const outputDir = path.join(workDir, '.vercel/output');
    const configPath = path.join(outputDir, 'config.json');
    expect(existsSync(configPath)).toBe(true);
    const configJson = JSON.parse(await readFile(configPath, 'utf8')) as {
      version: number;
      routes: readonly {
        handle?: string;
        src?: string;
        dest?: string;
        has?: readonly { type: string; key: string; value: string }[];
      }[];
    };
    expect(configJson.version).toBe(3);
    const mdRouteIndex = configJson.routes.findIndex(
      (route) =>
        route.dest === '/__server' &&
        route.has?.some(
          (cond) =>
            cond.type === 'header' && cond.key === 'accept' && cond.value.includes('text/markdown'),
        ),
    );
    const fsIndex = configJson.routes.findIndex((route) => route.handle === 'filesystem');
    expect(mdRouteIndex).toBeGreaterThanOrEqual(0);
    expect(fsIndex).toBeGreaterThan(mdRouteIndex);

    const staticDir = path.join(outputDir, 'static');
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

    functionEntry = await findFunctionEntry(path.join(outputDir, 'functions'));
  });

  afterAll(async () => {
    if (workDir.length > 0) {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  it('executes built Vercel function for /api/ping, Markdown negotiation, /mcp, and /docs/ 301', async () => {
    const mod = (await import(pathToFileURL(functionEntry).href)) as {
      default?:
        | ((req: Request) => Promise<Response> | Response)
        | { fetch?: (req: Request) => Promise<Response> | Response };
      fetch?: (req: Request) => Promise<Response> | Response;
    };
    const handler =
      typeof mod.default === 'function' ? mod.default : (mod.default?.fetch ?? mod.fetch);
    expect(typeof handler).toBe('function');
    if (typeof handler !== 'function') {
      throw new Error('Missing callable Vercel function export');
    }

    const ping = await invokeVercelHandler(handler, '/api/ping');
    expect(ping.status).toBe(200);
    assertSecurityHeaders(ping.headers);
    const pingJson = (await ping.json()) as { ok: boolean; adapter: string };
    expect(pingJson.ok).toBe(true);
    expect(pingJson.adapter).toBe('vercel');

    const docsMd = await invokeVercelHandler(handler, '/docs', {
      headers: { accept: 'text/markdown' },
    });
    expect(docsMd.status).toBe(200);
    expect(docsMd.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(docsMd.headers.get('vary')).toContain('Accept');
    assertSecurityHeaders(docsMd.headers);
    expect(await docsMd.text()).toContain('# Hybrid Docs Home');

    const guideMd = await invokeVercelHandler(handler, '/docs/guide', {
      headers: { accept: 'text/markdown' },
    });
    expect(guideMd.status).toBe(200);
    expect(guideMd.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(await guideMd.text()).toContain('# Adapter Guide');

    const mcpList = await invokeVercelHandler(handler, '/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(mcpList.status).toBe(200);
    const listJson = (await mcpList.json()) as {
      result: { tools: readonly { name: string }[] };
    };
    expect(listJson.result.tools.map((t) => t.name)).toContain('read_page');

    const mcpRead = await invokeVercelHandler(handler, '/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'read_page', arguments: { path: '/docs/guide' } },
      }),
    });
    expect(mcpRead.status).toBe(200);
    const readJson = (await mcpRead.json()) as {
      result: { content: readonly { text: string }[] };
    };
    expect(readJson.result.content[0]?.text).toContain('# Adapter Guide');

    const slashRes = await invokeVercelHandler(handler, '/docs/');
    expect(slashRes.status).toBe(301);
    expect(slashRes.headers.get('location')).toBe('/docs');
    assertSecurityHeaders(slashRes.headers);
  });
});
