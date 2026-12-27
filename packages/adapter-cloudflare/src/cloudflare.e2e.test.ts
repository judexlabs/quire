import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveQuireConfig } from '@judexlabs/quire-core';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { cloudflareAdapter } from './index.ts';
import { validateWranglerConfig } from './wrangler-check.ts';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, '../../..');
const CLI_PATH = path.join(REPO_ROOT, 'packages/quire/dist/cli.js');
const FIXTURE_DIR = path.join(REPO_ROOT, 'examples/l2-server-hybrid');
const WRANGLER_BIN = path.resolve(THIS_DIR, '../node_modules/wrangler/bin/wrangler.js');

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

const ANSI_PATTERN = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

function createLineWaiter(child: ChildProcess): {
  waitFor(pattern: RegExp): Promise<RegExpExecArray>;
  output(): string;
} {
  let stdoutBuf = '';
  let stderrBuf = '';
  const listeners = new Set<(text: string) => void>();

  child.stdout?.on('data', (chunk: Buffer) => {
    stdoutBuf += chunk.toString('utf8').replace(ANSI_PATTERN, '');
    for (const listener of listeners) {
      listener(stdoutBuf);
    }
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    stderrBuf += chunk.toString('utf8').replace(ANSI_PATTERN, '');
    for (const listener of listeners) {
      listener(`${stdoutBuf}\n${stderrBuf}`);
    }
  });

  return {
    output(): string {
      return `${stdoutBuf}\n${stderrBuf}`;
    },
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

describe('validateWranglerConfig (QUIRE-CF-001)', () => {
  it('flags missing run_worker_first entries, old compatibility_date, and missing asset flags', async () => {
    const config = await resolveQuireConfig(
      {
        site: { title: 'CF Test' },
        output: 'server',
        adapter: cloudflareAdapter(),
        docs: { basePath: '/docs' },
        server: { markdownNegotiation: true, mcp: true },
      },
      '/virtual/cf-site',
    );

    const badJsonc = `{
      // Inline comment with URL https://example.com
      "name": "test-worker",
      "compatibility_date": "2025-01-01",
      "compatibility_flags": [],
      "assets": {
        "not_found_handling": "single-page-application",
        "html_handling": "auto-trailing-slash",
        "run_worker_first": ["/api/*"],
      }
    }`;

    const diagnostics = validateWranglerConfig(badJsonc, config, 'wrangler.jsonc');
    expect(diagnostics.length).toBeGreaterThan(0);
    expect(diagnostics.every((d) => d.code === 'QUIRE-CF-001' && d.severity === 'error')).toBe(
      true,
    );
    const messages = diagnostics.map((d) => d.message).join('\n');
    expect(messages).toContain('compatibility_date');
    expect(messages).toContain('nodejs_compat');
    expect(messages).toContain('404-page');
    expect(messages).toContain('drop-trailing-slash');
    expect(messages).toContain('/mcp');
    expect(messages).toContain('/docs');

    const goodJsonc = `{
      // Complete configuration
      "$schema": "https://example.com/wrangler.json",
      "name": "test-worker",
      "compatibility_date": "2026-12-27",
      "compatibility_flags": ["nodejs_compat"],
      "assets": {
        "binding": "ASSETS",
        "not_found_handling": "404-page",
        "html_handling": "drop-trailing-slash",
        "run_worker_first": ["/api/*", "/mcp", "/docs", "/docs/*"],
      },
    }`;
    expect(validateWranglerConfig(goodJsonc, config, 'wrangler.jsonc')).toEqual([]);
  });

  it('requires locale-prefixed docs negotiation routes in run_worker_first when i18n is configured', async () => {
    const config = await resolveQuireConfig(
      {
        site: { title: 'CF i18n Test' },
        output: 'server',
        adapter: cloudflareAdapter(),
        i18n: {
          defaultLocale: 'en',
          locales: {
            en: { label: 'English' },
            'zh-cn': { label: 'Chinese' },
          },
        },
        docs: { basePath: '/docs' },
        server: { markdownNegotiation: true, mcp: true },
      },
      '/virtual/cf-i18n',
    );

    const missingLocaleJsonc = JSON.stringify({
      name: 'test-worker',
      compatibility_date: '2026-12-27',
      compatibility_flags: ['nodejs_compat'],
      assets: {
        not_found_handling: '404-page',
        html_handling: 'drop-trailing-slash',
        run_worker_first: ['/api/*', '/mcp', '/docs', '/docs/*'],
      },
    });
    const diagnostics = validateWranglerConfig(missingLocaleJsonc, config, 'wrangler.jsonc');
    expect(
      diagnostics.some((d) => d.code === 'QUIRE-CF-001' && d.message.includes('/zh-cn/docs')),
    ).toBe(true);
  });

  it('emits QUIRE-CF-001 via adapter check hook when run_worker_first is incomplete', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'quire-cf-check-'));
    try {
      await writeFile(
        path.join(tempDir, 'wrangler.jsonc'),
        JSON.stringify({
          name: 'bad-cf',
          compatibility_date: '2026-12-27',
          compatibility_flags: ['nodejs_compat'],
          assets: {
            not_found_handling: '404-page',
            html_handling: 'drop-trailing-slash',
            run_worker_first: ['/api/*'],
          },
        }),
        'utf8',
      );
      const adapter = cloudflareAdapter();
      const config = await resolveQuireConfig(
        {
          site: { title: 'CF Hook Test' },
          output: 'server',
          adapter,
          docs: { basePath: '/docs' },
          server: { markdownNegotiation: true, mcp: true },
        },
        tempDir,
      );
      const flat = [];
      for (const hook of adapter.checks ?? []) {
        flat.push(
          ...(await hook({
            rootDir: tempDir,
            outDir: path.join(tempDir, 'dist/client'),
            config,
            phase: 'source',
          })),
        );
      }
      expect(flat.some((d) => d.code === 'QUIRE-CF-001')).toBe(true);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});

describe('cloudflareAdapter E2E', () => {
  let workDir = '';
  let child: ChildProcess | undefined;
  let baseUrl = '';

  beforeAll(async () => {
    workDir = await mkdtemp(path.join(os.tmpdir(), 'quire-adapter-cf-'));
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

    const buildRes = await runCli(workDir, ['build'], { QUIRE_ADAPTER: 'cloudflare' });
    expect(buildRes.code, `${buildRes.stdout}\n${buildRes.stderr}`).toBe(0);

    const checkRes = await runCli(workDir, ['check', '--source-only'], {
      QUIRE_ADAPTER: 'cloudflare',
    });
    expect(checkRes.code, `${checkRes.stdout}\n${checkRes.stderr}`).toBe(0);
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
        cwd: workDir,
        env: { ...process.env, NO_COLOR: '1', CI: '1' },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    const waiter = createLineWaiter(child);
    await waiter.waitFor(/Ready on http:\/\/127\.0\.0\.1:\d+/i);
  });

  afterAll(async () => {
    await stopProcess(child);
    if (workDir.length > 0) {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  it('serves all 7 L2 HTTP checks plus static assets via wrangler dev --local', async () => {
    const home = await fetch(`${baseUrl}/`, { headers: { accept: 'text/html' } });
    expect(home.status).toBe(200);
    expect(home.headers.get('content-type')).toContain('text/html');
    expect(await home.text()).toContain('Quire L2 Hybrid Demo');

    const docsHtml = await fetch(`${baseUrl}/docs`, { headers: { accept: 'text/html' } });
    expect(docsHtml.status).toBe(200);
    expect(docsHtml.headers.get('content-type')).toContain('text/html');
    assertSecurityHeaders(docsHtml.headers);
    expect(await docsHtml.text()).toContain('Hybrid Docs Home');

    const docsMd = await fetch(`${baseUrl}/docs`, { headers: { accept: 'text/markdown' } });
    expect(docsMd.status).toBe(200);
    expect(docsMd.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(docsMd.headers.get('vary')).toContain('Accept');
    assertSecurityHeaders(docsMd.headers);
    expect(await docsMd.text()).toContain('# Hybrid Docs Home');

    const guideMd = await fetch(`${baseUrl}/docs/guide`, {
      headers: { accept: 'text/markdown' },
    });
    expect(guideMd.status).toBe(200);
    expect(guideMd.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(await guideMd.text()).toContain('# Adapter Guide');

    const ping = await fetch(`${baseUrl}/api/ping`);
    expect(ping.status).toBe(200);
    assertSecurityHeaders(ping.headers);
    expect(await ping.json()).toEqual({
      ok: true,
      adapter: 'cloudflare',
      hasEnv: true,
      hasWaitUntil: true,
      runtimeBinding: 'workerd',
    });

    const listRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      result: { tools: readonly { name: string }[] };
    };
    expect(listJson.result.tools.map((t) => t.name)).toContain('read_page');

    const readRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'read_page', arguments: { path: '/docs/guide' } },
      }),
    });
    expect(readRes.status).toBe(200);
    const readJson = (await readRes.json()) as {
      result: { content: readonly { text: string }[] };
    };
    expect(readJson.result.content[0]?.text).toContain('# Adapter Guide');

    const slashRes = await fetch(`${baseUrl}/docs/`, { redirect: 'manual' });
    expect(slashRes.status).toBe(301);
    expect(slashRes.headers.get('location')).toBe('/docs');
    assertSecurityHeaders(slashRes.headers);

    const llms = await fetch(`${baseUrl}/llms.txt`);
    expect(llms.status).toBe(200);
    expect(await llms.text()).toContain('Quire L2 Hybrid Demo');

    const pagefind = await fetch(`${baseUrl}/pagefind/pagefind.js`);
    expect(pagefind.status).toBe(200);

    const pagefindEntry = JSON.parse(
      await readFile(path.join(workDir, 'dist/client/pagefind/pagefind-entry.json'), 'utf8'),
    ) as { languages: Record<string, { page_count: number }> };
    expect(pagefindEntry.languages['en']?.page_count).toBeGreaterThanOrEqual(2);

    const wranglerOut = await readFile(path.join(workDir, 'dist/server/wrangler.json'), 'utf8');
    expect(wranglerOut).toContain('ASSETS');
  });
});
