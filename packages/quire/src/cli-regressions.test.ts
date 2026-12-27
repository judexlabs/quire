import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, '../../..');
const CLI_PATH = path.resolve(THIS_DIR, '../dist/cli.js');
const L0_DIR = path.join(REPO_ROOT, 'examples/l0-docs-only');

const tempDirs: string[] = [];

interface CliRunResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

async function makeLinkedTempProject(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  await mkdir(path.join(dir, 'docs'), { recursive: true });
  await symlink(path.join(L0_DIR, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
  return dir;
}

async function runCli(cwd: string, args: readonly string[]): Promise<CliRunResult> {
  return await new Promise((resolve, reject) => {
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

afterAll(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('quire CLI fix round 1 regressions', () => {
  describe('single data snapshot invocation', () => {
    let countsPath = '';
    let buildResult: CliRunResult;

    beforeAll(async () => {
      const dir = await makeLinkedTempProject('quire-data-once-');
      countsPath = path.join(dir, 'data-calls.json');
      await writeFile(countsPath, JSON.stringify({ config: 0, plugin: 0, pluginHook: 0 }), 'utf8');
      await writeFile(
        path.join(dir, 'package.json'),
        JSON.stringify({ name: 'data-once-site', private: true, type: 'module' }, null, 2),
        'utf8',
      );
      await writeFile(
        path.join(dir, 'docs/index.mdx'),
        '---\ntitle: Home\ndescription: Single data snapshot check\n---\n\n# Home\n',
        'utf8',
      );
      await writeFile(
        path.join(dir, 'quire.config.mjs'),
        [
          "import { readFileSync, writeFileSync } from 'node:fs';",
          `const COUNTS_FILE = ${JSON.stringify(countsPath)};`,
          'function bump(key) {',
          "  const counts = JSON.parse(readFileSync(COUNTS_FILE, 'utf8'));",
          '  counts[key] = (counts[key] ?? 0) + 1;',
          "  writeFileSync(COUNTS_FILE, JSON.stringify(counts), 'utf8');",
          '  return counts[key];',
          '}',
          'export default {',
          "  site: { title: 'Data Once' },",
          '  plugins: [',
          '    {',
          "      name: 'counter-plugin',",
          '      data: () => ({ pluginRun: bump("plugin") }),',
          '      config: () => ({ data: () => ({ pluginHookRun: bump("pluginHook") }) }),',
          '    },',
          '  ],',
          '  data: () => ({ configRun: bump("config") }),',
          '};',
          '',
        ].join('\n'),
        'utf8',
      );

      buildResult = await runCli(dir, ['build']);
    });

    it('invokes config.data() and plugin.data() exactly once during quire build', async () => {
      expect(buildResult.code, `${buildResult.stdout}\n${buildResult.stderr}`).toBe(0);

      const counts = JSON.parse(await readFile(countsPath, 'utf8')) as {
        readonly config: number;
        readonly plugin: number;
        readonly pluginHook: number;
      };
      expect(counts).toEqual({ config: 1, plugin: 1, pluginHook: 1 });
    });
  });

  describe('inferred site.title from package.json', () => {
    let dir = '';
    let buildResult: CliRunResult;

    beforeAll(async () => {
      dir = await makeLinkedTempProject('quire-inferred-title-');
      await writeFile(
        path.join(dir, 'package.json'),
        JSON.stringify({ name: 'inferred-docs-site', private: true, type: 'module' }, null, 2),
        'utf8',
      );
      await writeFile(
        path.join(dir, 'docs/index.mdx'),
        '---\ntitle: Home\ndescription: Inferred title check\n---\n\n# Home\n',
        'utf8',
      );
      await writeFile(
        path.join(dir, 'quire.config.mjs'),
        "export default { docs: { basePath: '/guide' } };\n",
        'utf8',
      );

      buildResult = await runCli(dir, ['build']);
    });

    it('allows quire.config.mjs omitting site.title and infers it from package.json', async () => {
      expect(buildResult.code, `${buildResult.stdout}\n${buildResult.stderr}`).toBe(0);

      const llms = await readFile(path.join(dir, 'dist/llms.txt'), 'utf8');
      expect(llms).toContain('# inferred-docs-site');
      expect(llms).toContain('/guide/index.md');
    });
  });
});
