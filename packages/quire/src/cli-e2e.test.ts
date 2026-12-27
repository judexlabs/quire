import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vite-plus/test';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, '../../..');
const CLI_PATH = path.resolve(THIS_DIR, '../dist/cli.js');
const L0_DIR = path.join(REPO_ROOT, 'examples/l0-docs-only');
const L1_DIR = path.join(REPO_ROOT, 'examples/l1-app-shell');

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

interface CliRunResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

async function runCli(cwd: string, args: readonly string[]): Promise<CliRunResult> {
  return await new Promise<CliRunResult>((resolve, reject) => {
    const child = spawn(process.execPath, [CLI_PATH, ...args], {
      cwd,
      env: { ...process.env, NO_COLOR: '1' },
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
    child.on('close', (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

function createLineWaiter(child: ChildProcess): {
  waitFor(pattern: RegExp): Promise<RegExpExecArray>;
  output(): string;
} {
  let stdoutBuf = '';
  let stderrBuf = '';
  const listeners = new Set<(text: string) => void>();

  child.stdout?.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8');
    stdoutBuf += text;
    for (const listener of listeners) {
      listener(stdoutBuf);
    }
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    stderrBuf += chunk.toString('utf8');
  });

  return {
    output(): string {
      return `${stdoutBuf}\n${stderrBuf}`;
    },
    async waitFor(pattern: RegExp): Promise<RegExpExecArray> {
      const existing = pattern.exec(stdoutBuf);
      if (existing !== null) {
        return existing;
      }
      if (child.exitCode !== null) {
        throw new Error(
          `Process exited with code ${child.exitCode} before matching ${pattern}\n${stdoutBuf}\n${stderrBuf}`,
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

async function stopChild(child: ChildProcess | undefined): Promise<void> {
  if (!child || child.exitCode !== null || child.killed) {
    return;
  }
  await new Promise<void>((resolve) => {
    child.once('exit', () => resolve());
    child.kill('SIGTERM');
  });
}

function extractStylesheetHrefs(html: string): string[] {
  const hrefs: string[] = [];
  const pattern = /<link\b[^>]*>/gi;
  let match = pattern.exec(html);
  while (match !== null) {
    const tag = match[0];
    if (/\brel\s*=\s*["']stylesheet["']/i.test(tag)) {
      const hrefMatch = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag);
      if (hrefMatch?.[1] !== undefined) {
        hrefs.push(hrefMatch[1]);
      }
    }
    match = pattern.exec(html);
  }
  return hrefs;
}

function extractAssetRefs(html: string): string[] {
  const refs: string[] = [];
  const attrPattern = /\b(?:href|src)\s*=\s*["']([^"']+)["']/gi;
  let match = attrPattern.exec(html);
  while (match !== null) {
    if (match[1] !== undefined) {
      refs.push(match[1]);
    }
    match = attrPattern.exec(html);
  }
  return refs;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('quire CLI static builds & checks', () => {
  let l0BuildResult: CliRunResult;
  let l1BuildResult: CliRunResult;

  beforeAll(async () => {
    l0BuildResult = await runCli(L0_DIR, ['build']);
  });

  beforeAll(async () => {
    l1BuildResult = await runCli(L1_DIR, ['build', '--base', '/quire-demo/']);
  });

  it('builds L0 docs-only static output with exact CSS hash parity and passes quire check', async () => {
    expect(l0BuildResult.code, `${l0BuildResult.stdout}\n${l0BuildResult.stderr}`).toBe(0);

    const distDir = path.join(L0_DIR, 'dist');
    const requiredFiles = [
      'index.html',
      'guide/index.html',
      '404.html',
      'index.md',
      'guide.md',
      'llms.txt',
      'llms-full.txt',
      'mcp-index.json',
      'sitemap.xml',
      'robots.txt',
      '_headers',
      'pagefind/pagefind.js',
    ];
    for (const relPath of requiredFiles) {
      expect(existsSync(path.join(distDir, relPath)), `expected dist/${relPath}`).toBe(true);
    }

    expect(existsSync(path.join(distDir, 'server'))).toBe(false);
    expect(existsSync(path.join(distDir, '404/index.html'))).toBe(false);

    const indexHtml = await readFile(path.join(distDir, 'index.html'), 'utf8');
    const stylesheets = extractStylesheetHrefs(indexHtml);
    expect(stylesheets.length).toBeGreaterThan(0);

    const assetsDir = path.join(distDir, 'assets');
    const cssFilesOnDisk = (await readdir(assetsDir)).filter((name) => name.endsWith('.css'));
    expect(cssFilesOnDisk.length).toBe(1);

    const cssName = cssFilesOnDisk[0] ?? '';
    expect(stylesheets.some((href) => href.endsWith(`/assets/${cssName}`))).toBe(true);

    const cssContent = await readFile(path.join(assetsDir, cssName), 'utf8');
    expect(cssContent).toMatch(/0?\.29em/);
    expect(cssContent).toContain('--background');

    const checkResult = await runCli(L0_DIR, ['check']);
    expect(checkResult.code, `${checkResult.stdout}\n${checkResult.stderr}`).toBe(0);

    const checkJsonResult = await runCli(L0_DIR, ['check', '--built', '--json']);
    expect(checkJsonResult.code, `${checkJsonResult.stdout}\n${checkJsonResult.stderr}`).toBe(0);
    const parsed = JSON.parse(checkJsonResult.stdout) as { ok: boolean; errorCount: number };
    expect(parsed.ok).toBe(true);
    expect(parsed.errorCount).toBe(0);
  });

  it('builds L1 bilingual app-shell with --base /quire-demo/, custom MDX lowering, and passes quire check', async () => {
    expect(l1BuildResult.code, `${l1BuildResult.stdout}\n${l1BuildResult.stderr}`).toBe(0);

    const distDir = path.join(L1_DIR, 'dist');
    const requiredFiles = [
      'index.html',
      'zh-cn/index.html',
      'docs/index.html',
      'docs/guide/index.html',
      'zh-cn/docs/index.html',
      'zh-cn/docs/guide/index.html',
      '404.html',
      'docs/index.md',
      'docs/guide.md',
      'zh-cn/docs/index.md',
      'zh-cn/docs/guide.md',
      'llms.txt',
      'llms-full.txt',
      'zh-cn/llms.txt',
      'zh-cn/llms-full.txt',
      'mcp-index.json',
      'sitemap.xml',
      'robots.txt',
      'pagefind/pagefind.js',
    ];
    for (const relPath of requiredFiles) {
      expect(existsSync(path.join(distDir, relPath)), `expected dist/${relPath}`).toBe(true);
    }
    expect(existsSync(path.join(distDir, 'server'))).toBe(false);

    const enHomeHtml = await readFile(path.join(distDir, 'index.html'), 'utf8');
    const enDocsHtml = await readFile(path.join(distDir, 'docs/index.html'), 'utf8');
    const zhDocsHtml = await readFile(path.join(distDir, 'zh-cn/docs/index.html'), 'utf8');
    const enDocsMd = await readFile(path.join(distDir, 'docs/index.md'), 'utf8');
    const zhDocsMd = await readFile(path.join(distDir, 'zh-cn/docs/index.md'), 'utf8');
    const llmsFull = await readFile(path.join(distDir, 'llms-full.txt'), 'utf8');

    expect(enHomeHtml).toContain('canary');
    expect(enDocsHtml).toContain('Latency:');
    expect(enDocsHtml).toContain('12ms');
    expect(enDocsHtml).toContain('canary');
    expect(zhDocsHtml).toContain('延迟:');
    expect(zhDocsHtml).toContain('canary');

    expect(enDocsMd).toContain('**Latency:** 12ms');
    expect(enDocsMd).toContain('**Channel:** canary');
    expect(enDocsMd).not.toContain('<MetricBadge');
    expect(zhDocsMd).toContain('**延迟:** 12ms');
    expect(zhDocsMd).not.toContain('<MetricBadge');
    expect(llmsFull).toContain('**Latency:** 12ms');
    expect(llmsFull).not.toContain('<MetricBadge');

    const assetsDir = path.join(distDir, 'assets');
    const cssFiles = (await readdir(assetsDir)).filter((name) => name.endsWith('.css'));
    expect(cssFiles.length).toBe(1);
    const cssContent = await readFile(path.join(assetsDir, cssFiles[0] ?? ''), 'utf8');
    expect(cssContent).toMatch(/0?\.23em/);

    for (const html of [enHomeHtml, enDocsHtml, zhDocsHtml]) {
      const refs = extractAssetRefs(html);
      const internalRootRefs = refs.filter((ref) => ref.startsWith('/') && !ref.startsWith('//'));
      expect(internalRootRefs.length).toBeGreaterThan(0);
      for (const ref of internalRootRefs) {
        expect(ref.startsWith('/quire-demo/'), `expected subpath prefix on "${ref}"`).toBe(true);
      }
    }

    expect(enDocsHtml).toContain('href="/quire-demo/docs/guide"');
    expect(enDocsHtml).toContain('href="/quire-demo/zh-cn/docs"');

    const checkResult = await runCli(L1_DIR, ['check', '--built', '--base', '/quire-demo/']);
    expect(checkResult.code, `${checkResult.stdout}\n${checkResult.stderr}`).toBe(0);
  });

  it('fails closed with QUIRE-CFG-001 when src/api/ping.ts exists in static mode', async () => {
    const tempDir = await makeTempDir('quire-cfg-001-');
    await mkdir(path.join(tempDir, 'docs'), { recursive: true });
    await mkdir(path.join(tempDir, 'src/api'), { recursive: true });
    await writeFile(
      path.join(tempDir, 'package.json'),
      JSON.stringify({ name: 'static-api-test', private: true, type: 'module' }, null, 2),
      'utf8',
    );
    await writeFile(
      path.join(tempDir, 'docs/index.mdx'),
      '---\ntitle: Home\ndescription: Test page\n---\n\n# Home\n',
      'utf8',
    );
    await writeFile(
      path.join(tempDir, 'src/api/ping.ts'),
      'export function GET() { return new Response("pong"); }\n',
      'utf8',
    );

    const buildResult = await runCli(tempDir, ['build']);
    expect(buildResult.code).not.toBe(0);
    expect(`${buildResult.stdout}\n${buildResult.stderr}`).toContain('QUIRE-CFG-001');

    const checkResult = await runCli(tempDir, ['check', '--source-only']);
    expect(checkResult.code).toBe(1);
    expect(`${checkResult.stdout}\n${checkResult.stderr}`).toContain('QUIRE-CFG-001');
  });

  it('scaffolds minimal L0 files with quire init', async () => {
    const tempDir = await makeTempDir('quire-init-');
    const result = await runCli(tempDir, ['init']);
    expect(result.code, `${result.stdout}\n${result.stderr}`).toBe(0);
    expect(existsSync(path.join(tempDir, 'docs/index.mdx'))).toBe(true);
    const pkg = JSON.parse(await readFile(path.join(tempDir, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
    };
    expect(pkg.scripts?.['dev']).toBe('quire dev');
    expect(pkg.scripts?.['build']).toBe('quire build');
    expect(pkg.scripts?.['preview']).toBe('quire preview');
    expect(pkg.scripts?.['check']).toBe('quire check');
  });
});

describe('repeat L0 build CSS hash parity', () => {
  let firstCssFiles: string[] = [];
  let rebuildResult: CliRunResult;

  beforeAll(async () => {
    const firstBuild = await runCli(L0_DIR, ['build']);
    expect(firstBuild.code, `${firstBuild.stdout}\n${firstBuild.stderr}`).toBe(0);
    firstCssFiles = (await readdir(path.join(L0_DIR, 'dist/assets'))).filter((name) =>
      name.endsWith('.css'),
    );
  });

  beforeAll(async () => {
    rebuildResult = await runCli(L0_DIR, ['build']);
  });

  it('produces identical CSS hash on repeat L0 build without .gitignore', async () => {
    expect(rebuildResult.code, `${rebuildResult.stdout}\n${rebuildResult.stderr}`).toBe(0);
    const cssFilesAfterRebuild = (await readdir(path.join(L0_DIR, 'dist/assets'))).filter((name) =>
      name.endsWith('.css'),
    );
    expect(firstCssFiles.length).toBe(1);
    expect(cssFilesAfterRebuild).toEqual(firstCssFiles);
  });
});

describe('quire preview server', () => {
  let child: ChildProcess | undefined;
  let baseUrl = '';
  let port = 0;

  beforeAll(async () => {
    const buildResult = await runCli(L0_DIR, ['build']);
    expect(buildResult.code, `${buildResult.stdout}\n${buildResult.stderr}`).toBe(0);
  });

  beforeAll(async () => {
    child = spawn(process.execPath, [CLI_PATH, 'preview', '--port', '0', '--host', '127.0.0.1'], {
      cwd: L0_DIR,
      env: { ...process.env, NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const waiter = createLineWaiter(child);
    const match = await waiter.waitFor(/http:\/\/127\.0\.0\.1:(\d+)/);
    port = Number.parseInt(match[1] ?? '0', 10);
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await stopChild(child);
  });

  it('serves built L0 static dist including 404.html and rejects malformed URLs with 400', async () => {
    const home = await fetch(`${baseUrl}/`);
    expect(home.status).toBe(200);
    expect(await home.text()).toContain('Welcome to L0 Docs');

    const guide = await fetch(`${baseUrl}/guide`);
    expect(guide.status).toBe(200);
    expect(await guide.text()).toContain('Sentinel MDX Utility');

    const missing = await fetch(`${baseUrl}/does-not-exist`);
    expect(missing.status).toBe(404);
    expect(await missing.text()).toContain('<!DOCTYPE html');

    const rawResponse = await new Promise<string>((resolve, reject) => {
      const socket = net.createConnection({ host: '127.0.0.1', port }, () => {
        socket.write(
          'GET http://[invalid HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n',
        );
      });
      let data = '';
      socket.on('data', (chunk: Buffer) => {
        data += chunk.toString('utf8');
      });
      socket.on('end', () => resolve(data));
      socket.on('error', reject);
    });
    expect(rawResponse).toMatch(/^HTTP\/1\.1 400\b/);
    expect(rawResponse.toLowerCase()).toContain('x-content-type-options: nosniff');
    expect(await fetch(`${baseUrl}/`).then((res) => res.status)).toBe(200);
  });
});

describe('quire dev HMR server', () => {
  let workDir = '';
  let guidePath = '';
  let originalGuide = '';
  let child: ChildProcess | undefined;
  let waiter: ReturnType<typeof createLineWaiter> | undefined;
  let baseUrl = '';

  beforeAll(async () => {
    workDir = await mkdtemp(path.join(os.tmpdir(), 'quire-dev-hmr-'));
    await cp(path.join(L0_DIR, 'package.json'), path.join(workDir, 'package.json'));
    await cp(path.join(L0_DIR, 'docs'), path.join(workDir, 'docs'), { recursive: true });
    await symlink(path.join(L0_DIR, 'node_modules'), path.join(workDir, 'node_modules'), 'dir');

    guidePath = path.join(workDir, 'docs/guide.mdx');
    originalGuide = await readFile(guidePath, 'utf8');
    child = spawn(process.execPath, [CLI_PATH, 'dev', '--port', '0', '--host', '127.0.0.1'], {
      cwd: workDir,
      env: { ...process.env, NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    waiter = createLineWaiter(child);
    const match = await waiter.waitFor(/http:\/\/127\.0\.0\.1:(\d+)/);
    baseUrl = `http://127.0.0.1:${match[1] ?? ''}`;
  });

  afterAll(async () => {
    await stopChild(child);
    if (workDir.length > 0) {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  it('serves / and /guide from a temp copy and reflects external MDX edits live via HMR', async () => {
    const home = await fetch(`${baseUrl}/`, { headers: { accept: 'text/html' } });
    expect(home.status).toBe(200);
    expect(await home.text()).toContain('Welcome to L0 Docs');

    const guideInitial = await fetch(`${baseUrl}/guide`, { headers: { accept: 'text/html' } });
    expect(guideInitial.status).toBe(200);
    expect(await guideInitial.text()).toContain('Sentinel MDX Utility');

    const marker = `HMR-LIVE-MARKER-${Date.now()}`;
    await writeFile(guidePath, `${originalGuide}\n\n${marker}\n`, 'utf8');
    await waiter?.waitFor(/page reload docs\/guide\.mdx/);

    const guideUpdated = await fetch(`${baseUrl}/guide`, { headers: { accept: 'text/html' } });
    expect(guideUpdated.status).toBe(200);
    expect(await guideUpdated.text()).toContain(marker);
  });
});
