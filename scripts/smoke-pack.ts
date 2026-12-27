import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeL0StaticSite, writeL2CloudflareSite } from './smoke-pack-fixtures.ts';
import { PUBLISH_ORDER } from './verify-release-tag.ts';

export interface PackVerificationResult {
  readonly tarballs: Readonly<Record<string, string>>;
  readonly packageCount: number;
}

const INTERNAL_PKG_RE = /@judexlabs\/quire-(?:core|theme|adapter-)/;
const NODE_IMPORT_RE = /(?:from\s+['"]node:|import\(\s*['"]node:|require\(\s*['"]node:)/;
const RELATIVE_JS_IMPORT_RE = /(?:from|import)\s*\(?\s*['"](\.[^'"]+\.js)['"]/g;
const RUNTIME_NEUTRAL_ENTRIES = [
  'package/dist/theme.js',
  'package/dist/server.js',
  'package/dist/adapters/cloudflare-worker-entry.js',
] as const;

const FORBIDDEN_MARKERS: readonly { readonly label: string; readonly token: string }[] = [
  { label: 'org domain', token: ['judexlabs', 'com'].join('.') },
  { label: 'ecosystem switcher', token: ['Ecosystem', 'Switcher'].join('') },
  { label: 'brand spec id', token: ['06', 'B'].join('') },
  { label: 'private inquest repo', token: ['inquest', 'private'].join('-') },
  { label: 'internal control plane', token: ['cur', 'ia'].join('') },
  { label: 'internal identity domain', token: ['id', 'judexlabs', 'com'].join('.') },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function collectExportTargets(value: unknown, out: string[]): void {
  if (typeof value === 'string') {
    if (value.startsWith('./') && !value.includes('*')) {
      out.push(`package/${value.slice(2)}`);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectExportTargets(item, out);
    }
    return;
  }
  if (isRecord(value)) {
    for (const entry of Object.values(value)) {
      collectExportTargets(entry, out);
    }
  }
}

function checkNoWorkspaceOrInternalSpecs(pkgName: string, pkgJson: Record<string, unknown>): void {
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies'] as const) {
    const record = pkgJson[field];
    if (!isRecord(record)) {
      continue;
    }
    for (const [depName, spec] of Object.entries(record)) {
      if (INTERNAL_PKG_RE.test(depName)) {
        throw new Error(
          `Packed ${pkgName}/package.json declares unpublished internal package "${field}.${depName}".`,
        );
      }
      if (typeof spec === 'string' && spec.startsWith('workspace:')) {
        throw new Error(
          `Packed ${pkgName}/package.json still contains unresolved "${field}.${depName}": "${spec}".`,
        );
      }
    }
  }
}

function readTarEntryText(tarballPath: string, entryPath: string): string {
  return execFileSync('tar', ['-xOzf', tarballPath, entryPath], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
}

function listTarEntries(tarballPath: string): string[] {
  const output = execFileSync('tar', ['-tzf', tarballPath], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function verifyRuntimeNeutralGraph(tarballPath: string, entrySet: ReadonlySet<string>): void {
  const visited = new Set<string>();
  const queue: string[] = [...RUNTIME_NEUTRAL_ENTRIES];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined || visited.has(current)) {
      continue;
    }
    visited.add(current);
    if (!entrySet.has(current)) {
      throw new Error(`Packed @judexlabs/quire is missing runtime-neutral entry "${current}".`);
    }
    const content = readTarEntryText(tarballPath, current);
    if (NODE_IMPORT_RE.test(content)) {
      throw new Error(
        `Packed @judexlabs/quire runtime-neutral module "${current}" contains a forbidden node: import.`,
      );
    }
    const baseDir = path.posix.dirname(current);
    for (const match of content.matchAll(RELATIVE_JS_IMPORT_RE)) {
      const rel = match[1];
      if (rel !== undefined) {
        const next = path.posix.normalize(path.posix.join(baseDir, rel));
        if (!visited.has(next)) {
          queue.push(next);
        }
      }
    }
  }
}

/**
 * Packs the 2 published Quire packages (`@judexlabs/quire` and `@judexlabs/quire-preset-judex`)
 * into `packDir` and verifies tarball contents, manifest targets, zero unpublished internal
 * package references, zero `node:` leaks in browser/edge bundles, and zero org leaks.
 */
export async function verifyPackedTarballs(options: {
  readonly rootDir: string;
  readonly packDir: string;
}): Promise<PackVerificationResult> {
  await mkdir(options.packDir, { recursive: true });
  const tarballs: Record<string, string> = {};

  for (const [pkgName] of PUBLISH_ORDER) {
    const before = new Set(await readdir(options.packDir));
    execFileSync('pnpm', ['--filter', pkgName, 'pack', '--pack-destination', options.packDir], {
      cwd: options.rootDir,
      stdio: 'pipe',
    });
    const after = await readdir(options.packDir);
    const created = after.find((name) => name.endsWith('.tgz') && !before.has(name));
    if (created === undefined) {
      throw new Error(`Failed to locate packed tarball for ${pkgName} in ${options.packDir}.`);
    }
    const tarballPath = path.join(options.packDir, created);
    tarballs[pkgName] = tarballPath;

    const entries = listTarEntries(tarballPath);
    const entrySet = new Set(entries);

    for (const required of ['package/package.json', 'package/LICENSE', 'package/README.md']) {
      if (!entrySet.has(required)) {
        throw new Error(`Packed ${pkgName} is missing required entry "${required}".`);
      }
    }

    const leakedTest = entries.find((entry) => /\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(entry));
    if (leakedTest !== undefined) {
      throw new Error(`Packed ${pkgName} must not include test file "${leakedTest}".`);
    }

    const rawPkgJson = readTarEntryText(tarballPath, 'package/package.json');
    const parsedPkg: unknown = JSON.parse(rawPkgJson);
    if (!isRecord(parsedPkg)) {
      throw new Error(`Packed ${pkgName}/package.json is not a JSON object.`);
    }
    if (parsedPkg['private'] === true) {
      throw new Error(`Packed ${pkgName}/package.json must not be marked "private": true.`);
    }
    checkNoWorkspaceOrInternalSpecs(pkgName, parsedPkg);

    const targets: string[] = [];
    collectExportTargets(parsedPkg['exports'], targets);
    collectExportTargets(parsedPkg['main'], targets);
    collectExportTargets(parsedPkg['types'], targets);
    collectExportTargets(parsedPkg['bin'], targets);
    for (const target of targets) {
      if (!entrySet.has(target)) {
        throw new Error(`Packed ${pkgName} declares missing target "${target}".`);
      }
    }

    const distEntries = entries.filter(
      (entry) => entry.startsWith('package/dist/') && /\.(?:js|mjs|d\.ts|css|ts|tsx)$/.test(entry),
    );
    for (const distEntry of distEntries) {
      const content = readTarEntryText(tarballPath, distEntry);
      if (/\.(?:js|mjs|d\.ts)$/.test(distEntry) && INTERNAL_PKG_RE.test(content)) {
        throw new Error(
          `Packed ${pkgName} (${distEntry}) references an unpublished internal Quire package.`,
        );
      }
      if (pkgName === '@judexlabs/quire') {
        for (const marker of FORBIDDEN_MARKERS) {
          if (content.includes(marker.token)) {
            throw new Error(
              `Packed neutral package ${pkgName} (${distEntry}) contains forbidden ${marker.label}.`,
            );
          }
        }
      }
    }

    if (pkgName === '@judexlabs/quire') {
      const cliJs = readTarEntryText(tarballPath, 'package/dist/cli.js');
      if (!cliJs.startsWith('#!/usr/bin/env node')) {
        throw new Error('Packed @judexlabs/quire dist/cli.js is missing node shebang.');
      }
      for (const requiredAsset of [
        'package/dist/styles/theme.css',
        'package/dist/styles/fonts.css',
        'package/dist/runtime/netlify-entry.mjs',
      ]) {
        if (!entrySet.has(requiredAsset)) {
          throw new Error(`Packed @judexlabs/quire is missing "${requiredAsset}".`);
        }
      }
      if (!entries.some((entry) => entry.startsWith('package/dist/theme-src/'))) {
        throw new Error('Packed @judexlabs/quire is missing bundled theme-src/ files.');
      }
      verifyRuntimeNeutralGraph(tarballPath, entrySet);
    }

    if (pkgName === '@judexlabs/quire-preset-judex') {
      for (const slotFile of ['package/dist/slots/index.js', 'package/src/slots/index.tsx']) {
        if (!entrySet.has(slotFile)) {
          throw new Error(`Packed @judexlabs/quire-preset-judex is missing "${slotFile}".`);
        }
      }
    }
  }

  return {
    tarballs,
    packageCount: PUBLISH_ORDER.length,
  };
}

function assertFileContains(filePath: string, content: string, expected: string): void {
  if (!content.includes(expected)) {
    throw new Error(`Expected ${filePath} to contain ${JSON.stringify(expected)}.`);
  }
}

async function copyTarballsToVendor(
  siteDir: string,
  tarballs: Readonly<Record<string, string>>,
  names: readonly string[],
): Promise<Record<string, string>> {
  const vendorDir = path.join(siteDir, 'vendor');
  await mkdir(vendorDir, { recursive: true });
  const specs: Record<string, string> = {};
  for (const name of names) {
    const src = tarballs[name];
    if (src === undefined) {
      throw new Error(`Missing tarball path for ${name}.`);
    }
    const base = path.basename(src);
    await copyFile(src, path.join(vendorDir, base));
    specs[name] = `file:./vendor/${base}`;
  }
  return specs;
}

/**
 * Packs both published Quire packages, installs them into two isolated standalone temp
 * projects outside the workspace (L0 static with zero adapter peers, and L2 Cloudflare + Judex),
 * and verifies `quire build` + `quire check` end-to-end with zero internal overrides.
 */
export async function runStandaloneConsumerSmoke(options: {
  readonly rootDir: string;
}): Promise<PackVerificationResult> {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'quire-smoke-consumer-'));
  try {
    const packDir = path.join(tempRoot, 'tarballs');
    const packed = await verifyPackedTarballs({ rootDir: options.rootDir, packDir });
    const env = {
      ...process.env,
      npm_config_manage_package_manager_versions: 'false',
      NO_COLOR: '1',
    };

    const l0Dir = path.join(tempRoot, 'l0-static');
    const l0Specs = await copyTarballsToVendor(l0Dir, packed.tarballs, ['@judexlabs/quire']);
    await writeL0StaticSite(l0Dir, l0Specs['@judexlabs/quire'] ?? '');
    execFileSync('pnpm', ['install', '--prefer-offline'], { cwd: l0Dir, env, stdio: 'inherit' });
    for (const forbiddenPeer of ['wrangler', 'nitro', '@cloudflare/vite-plugin']) {
      if (existsSync(path.join(l0Dir, 'node_modules', forbiddenPeer))) {
        throw new Error(
          `L0 static install unexpectedly installed optional peer "${forbiddenPeer}".`,
        );
      }
    }
    execFileSync('pnpm', ['exec', 'quire', 'build'], { cwd: l0Dir, env, stdio: 'inherit' });
    execFileSync('pnpm', ['exec', 'quire', 'check'], { cwd: l0Dir, env, stdio: 'inherit' });

    const l0Html = await readFile(path.join(l0Dir, 'dist', 'index.html'), 'utf8');
    const l0Md = await readFile(path.join(l0Dir, 'dist', 'index.md'), 'utf8');
    const l0Llms = await readFile(path.join(l0Dir, 'dist', 'llms.txt'), 'utf8');
    assertFileContains('l0 dist/index.html', l0Html, 'Static Overview');
    assertFileContains('l0 dist/index.md', l0Md, '`L0`');
    assertFileContains('l0 dist/llms.txt', l0Llms, 'Static Overview');
    const l0Assets = path.join(l0Dir, 'dist', 'assets');
    if (
      !existsSync(l0Assets) ||
      !(await readdir(l0Assets)).some((name) => name.endsWith('.woff2'))
    ) {
      throw new Error('Expected self-hosted .woff2 font assets in L0 dist/assets/.');
    }

    const l2Dir = path.join(tempRoot, 'l2-cloudflare');
    const l2Specs = await copyTarballsToVendor(l2Dir, packed.tarballs, [
      '@judexlabs/quire',
      '@judexlabs/quire-preset-judex',
    ]);
    await writeL2CloudflareSite(
      l2Dir,
      l2Specs['@judexlabs/quire'] ?? '',
      l2Specs['@judexlabs/quire-preset-judex'] ?? '',
    );
    execFileSync('pnpm', ['install', '--prefer-offline'], { cwd: l2Dir, env, stdio: 'inherit' });
    if (existsSync(path.join(l2Dir, 'node_modules', 'nitro'))) {
      throw new Error('L2 Cloudflare install unexpectedly installed optional peer "nitro".');
    }
    execFileSync('pnpm', ['exec', 'quire', 'build'], { cwd: l2Dir, env, stdio: 'inherit' });
    execFileSync('pnpm', ['exec', 'quire', 'check'], { cwd: l2Dir, env, stdio: 'inherit' });

    const clientDir = path.join(l2Dir, 'dist', 'client');
    const enDocsHtml = await readFile(path.join(clientDir, 'docs', 'index.html'), 'utf8');
    const zhDocsHtml = await readFile(path.join(clientDir, 'zh-cn', 'docs', 'index.html'), 'utf8');
    const enDocsMd = await readFile(path.join(clientDir, 'docs', 'index.md'), 'utf8');
    const headersText = await readFile(path.join(clientDir, '_headers'), 'utf8');

    for (const [label, html] of [
      ['docs/index.html', enDocsHtml],
      ['zh-cn/docs/index.html', zhDocsHtml],
    ] as const) {
      assertFileContains(label, html, 'rel="canonical"');
      assertFileContains(label, html, 'hrefLang="zh-CN"');
      assertFileContains(label, html, 'application/ld+json');
      assertFileContains(label, html, 'rubric-heading-anchor');
    }
    assertFileContains('zh-cn/docs/index.html', zhDocsHtml, '在 GitHub 上编辑此页');
    assertFileContains('docs/index.md', enDocsMd, '`MIT`');
    if (/<\/?(?:Badge|Callout|Card)\b/.test(enDocsMd)) {
      throw new Error('Raw JSX leaked into docs/index.md in standalone smoke test.');
    }
    assertFileContains('_headers', headersText, '/ecosystem.json');
    assertFileContains('_headers', headersText, 'Access-Control-Allow-Origin: *');
    assertFileContains('_headers', headersText, 'X-Content-Type-Options: nosniff');
    assertFileContains('_headers', headersText, '/assets/*');
    const l2Assets = path.join(clientDir, 'assets');
    if (
      !existsSync(l2Assets) ||
      !(await readdir(l2Assets)).some((name) => name.endsWith('.woff2'))
    ) {
      throw new Error('Expected self-hosted .woff2 font assets in L2 dist/client/assets/.');
    }

    return packed;
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}

async function runCli(argv: readonly string[]): Promise<void> {
  const checkOnly = argv.includes('--check-only');
  const rootDir = process.cwd();
  if (checkOnly) {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'quire-pack-check-'));
    try {
      const result = await verifyPackedTarballs({
        rootDir,
        packDir: path.join(tempRoot, 'tarballs'),
      });
      process.stdout.write(
        `Packed tarball check passed (${result.packageCount} packages verified).\n`,
      );
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
    return;
  }

  const result = await runStandaloneConsumerSmoke({ rootDir });
  process.stdout.write(
    `Standalone consumer smoke passed (${result.packageCount} packages packed; L0 static and L2 Cloudflare builds/checks passed).\n`,
  );
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  await runCli(process.argv.slice(2));
}
