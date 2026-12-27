import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  QuireConfigError,
  resolveQuireConfig,
  type CheckDiagnostic,
  type QuireConfig,
  type ResolvedQuireConfig,
} from '@judexlabs/quire-core';

export interface LoadedQuireProject {
  readonly config: ResolvedQuireConfig;
  readonly configModulePath?: string;
  readonly hasCustomHome: boolean;
}

const CONFIG_CANDIDATES = [
  'quire.config.ts',
  'quire.config.mts',
  'quire.config.js',
  'quire.config.mjs',
] as const;

const HOME_PAGE_CANDIDATES = ['index.tsx', 'index.ts', 'index.jsx', 'index.js'] as const;

function normalizeBase(base: string): string {
  const trimmed = base.trim();
  if (trimmed === '' || trimmed === '/') {
    return '/';
  }
  return `/${trimmed.replace(/^\/+/, '').replace(/\/+$/, '')}/`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isQuireConfigCandidate(value: unknown): value is QuireConfig {
  if (!isRecord(value)) {
    return false;
  }
  const site = value['site'];
  return isRecord(site) && typeof site['title'] === 'string' && site['title'].length > 0;
}

export function findQuireConfigFile(rootDir: string): string | undefined {
  for (const candidate of CONFIG_CANDIDATES) {
    const absPath = path.join(rootDir, candidate);
    if (existsSync(absPath)) {
      return absPath;
    }
  }
  return undefined;
}

export function detectHasCustomHome(rootDir: string, pagesDir = 'src/pages'): boolean {
  const absPagesDir = path.resolve(rootDir, pagesDir);
  return HOME_PAGE_CANDIDATES.some((name) => existsSync(path.join(absPagesDir, name)));
}

async function listFilesRecursively(dir: string): Promise<string[]> {
  let entries: import('node:fs').Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
  entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
  const out: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') {
      continue;
    }
    const absPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await listFilesRecursively(absPath)));
    } else if (entry.isFile()) {
      out.push(absPath);
    }
  }
  return out;
}

export async function assertStaticServerBoundary(
  config: ResolvedQuireConfig,
): Promise<readonly CheckDiagnostic[]> {
  if (config.output !== 'static') {
    return [];
  }
  const diagnostics: CheckDiagnostic[] = [];
  if (config.server.mcp.enabled) {
    diagnostics.push({
      code: 'QUIRE-CFG-001',
      severity: 'error',
      message: 'server.mcp cannot be enabled while output is "static".',
      hint: 'Switch output to "server" with an adapter, or disable server.mcp.',
    });
  }
  if (config.server.markdownNegotiation) {
    diagnostics.push({
      code: 'QUIRE-CFG-001',
      severity: 'error',
      message: 'server.markdownNegotiation cannot be enabled while output is "static".',
      hint: 'Switch output to "server" with an adapter, or disable server.markdownNegotiation.',
    });
  }
  const apiDir = path.resolve(config.rootDir, config.server.apiDir);
  const apiFiles = await listFilesRecursively(apiDir);
  for (const apiFile of apiFiles) {
    const rel = path.relative(config.rootDir, apiFile).split(path.sep).join('/');
    diagnostics.push({
      code: 'QUIRE-CFG-001',
      severity: 'error',
      file: rel,
      message: `API route "${rel}" is present while output is "static".`,
      hint: 'Switch output to "server" with an adapter, or remove files under server.apiDir.',
    });
  }
  return diagnostics;
}

export function formatDiagnostic(diagnostic: CheckDiagnostic): string {
  const location =
    diagnostic.file !== undefined
      ? diagnostic.line !== undefined
        ? `${diagnostic.file}:${diagnostic.line}`
        : diagnostic.file
      : undefined;
  const prefix = `[${diagnostic.severity.toUpperCase()}] ${diagnostic.code}`;
  const hint = diagnostic.hint !== undefined ? `\n  hint: ${diagnostic.hint}` : '';
  return location !== undefined
    ? `${prefix} ${location} — ${diagnostic.message}${hint}`
    : `${prefix} — ${diagnostic.message}${hint}`;
}

export async function loadQuireProject(
  rootDir: string,
  options?: { readonly base?: string; readonly cacheBust?: boolean },
): Promise<LoadedQuireProject> {
  const resolvedRoot = path.resolve(rootDir);
  const configModulePath = findQuireConfigFile(resolvedRoot);
  let rawConfig: QuireConfig | undefined;

  if (configModulePath !== undefined) {
    const url = pathToFileURL(configModulePath).href;
    const importHref = options?.cacheBust ? `${url}?t=${Date.now()}` : url;
    let loaded: unknown;
    try {
      loaded = await import(importHref);
    } catch (error) {
      throw new QuireConfigError(
        'QUIRE-CFG-003',
        `Failed to load ${path.basename(configModulePath)}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const candidate = isRecord(loaded) ? (loaded['default'] ?? loaded['config']) : undefined;
    if (!isRecord(candidate) || !isQuireConfigCandidate(candidate)) {
      throw new QuireConfigError(
        'QUIRE-CFG-003',
        `${path.basename(configModulePath)} must default-export a Quire config object with site.title.`,
      );
    }
    rawConfig = candidate;
  }

  const hasCustomHome = detectHasCustomHome(resolvedRoot, rawConfig?.pages?.dir);
  const resolved = await resolveQuireConfig(rawConfig, resolvedRoot, { hasCustomHome });
  const config: ResolvedQuireConfig =
    options?.base !== undefined
      ? {
          ...resolved,
          site: {
            ...resolved.site,
            base: normalizeBase(options.base),
          },
        }
      : resolved;

  return {
    config,
    ...(configModulePath !== undefined ? { configModulePath } : {}),
    hasCustomHome,
  };
}
