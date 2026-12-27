import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { PageMeta, ResolvedQuireConfig } from '@judexlabs/quire-core';

export interface ShellPageSpec {
  readonly filePath: string;
  readonly routePath: string;
  readonly isDynamic?: boolean;
  readonly isIndex?: boolean;
  readonly meta?: PageMeta;
  readonly staticParams?: readonly Readonly<Record<string, string>>[];
}

export interface ShellApiSpec {
  readonly filePath: string;
  readonly routePath: string;
  readonly isIndex?: boolean;
}

const PAGE_EXTENSIONS = ['.tsx', '.ts', '.jsx', '.js'] as const;
const API_EXTENSIONS = ['.ts', '.js', '.mts', '.mjs'] as const;
const PAGE_META_PATTERN = /export\s+const\s+pageMeta\s*=\s*(\{[\s\S]*?\})\s*;/;

function compareStrings(left: string, right: string): number {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

function isIgnoredFile(fileName: string): boolean {
  return (
    fileName.startsWith('.') ||
    fileName.startsWith('_') ||
    /\.test\.[cm]?[jt]sx?$/i.test(fileName) ||
    /\.spec\.[cm]?[jt]sx?$/i.test(fileName)
  );
}

function findFirstExisting(candidates: readonly string[]): string | undefined {
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function fileStemToRouteSegments(relPath: string): {
  readonly routePath: string;
  readonly isDynamic: boolean;
  readonly isIndex: boolean;
} {
  const withoutExt = relPath.replace(/\.[cm]?[jt]sx?$/i, '');
  const rawSegments = withoutExt.split('/').filter((segment) => segment.length > 0);
  const isIndex = rawSegments.at(-1) === 'index';
  if (isIndex) {
    rawSegments.pop();
  }
  let isDynamic = false;
  const mapped = rawSegments.map((segment) => {
    if (segment.startsWith('[...') && segment.endsWith(']')) {
      isDynamic = true;
      return '$';
    }
    if (segment.startsWith('[') && segment.endsWith(']')) {
      isDynamic = true;
      return `$${segment.slice(1, -1)}`;
    }
    return segment;
  });
  return {
    routePath: mapped.length === 0 ? '/' : `/${mapped.join('/')}`,
    isDynamic,
    isIndex,
  };
}

function parseStaticPageMeta(source: string): PageMeta | undefined {
  const match = PAGE_META_PATTERN.exec(source);
  if (!match || match[1] === undefined) {
    return undefined;
  }
  const block = match[1];
  const titleMatch = /title\s*:\s*['"]([^'"]+)['"]/.exec(block);
  if (!titleMatch || titleMatch[1] === undefined) {
    return undefined;
  }
  const descriptionMatch = /description\s*:\s*['"]([^'"]+)['"]/.exec(block);
  const layoutMatch = /layout\s*:\s*['"](page|docs|bare)['"]/.exec(block);
  const noindexMatch = /noindex\s*:\s*(true|false)/.exec(block);
  const localesMatch = /locales\s*:\s*\[([^\]]*)\]/.exec(block);
  const locales =
    localesMatch && localesMatch[1] !== undefined
      ? [...localesMatch[1].matchAll(/['"]([^'"]+)['"]/g)]
          .map((item) => item[1])
          .filter((item): item is string => item !== undefined && item.length > 0)
      : undefined;

  return {
    title: titleMatch[1],
    ...(descriptionMatch?.[1] !== undefined ? { description: descriptionMatch[1] } : {}),
    ...(layoutMatch?.[1] === 'page' || layoutMatch?.[1] === 'docs' || layoutMatch?.[1] === 'bare'
      ? { layout: layoutMatch[1] }
      : {}),
    ...(locales !== undefined && locales.length > 0 ? { locales } : {}),
    ...(noindexMatch?.[1] !== undefined ? { noindex: noindexMatch[1] === 'true' } : {}),
  };
}

async function collectFiles(
  baseDir: string,
  currentDir: string,
  extensions: readonly string[],
  out: string[],
): Promise<void> {
  let entries: import('node:fs').Dirent[];
  try {
    entries = await readdir(currentDir, { withFileTypes: true });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return;
    }
    throw error;
  }
  entries.sort((left, right) => compareStrings(left.name, right.name));
  for (const entry of entries) {
    if (isIgnoredFile(entry.name) || entry.name === 'node_modules') {
      continue;
    }
    const absPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      await collectFiles(baseDir, absPath, extensions, out);
      continue;
    }
    if (entry.isFile() && extensions.some((ext) => entry.name.endsWith(ext))) {
      out.push(path.relative(baseDir, absPath).split(path.sep).join('/'));
    }
  }
}

/**
 * Resolves ordered theme slot modules (plugin slots first, then explicit or
 * convention-discovered `src/theme/slots.{tsx,ts,jsx,js}`).
 */
export function discoverThemeSlotModules(config: ResolvedQuireConfig): readonly string[] {
  const result = [...config.theme.slotModules].map((entry) =>
    path.isAbsolute(entry) ? entry : path.resolve(config.rootDir, entry),
  );
  if (config.theme.slots === undefined) {
    const discovered = findFirstExisting(
      PAGE_EXTENSIONS.map((ext) => path.join(config.rootDir, 'src', 'theme', `slots${ext}`)),
    );
    if (discovered !== undefined && !result.includes(discovered)) {
      result.push(discovered);
    }
  }
  return result;
}

/**
 * Resolves ordered MDX component modules: plugin `mdxComponents` first, then
 * `theme.components`, then explicit user `mdx.components` or convention-discovered
 * `src/mdx/components.{tsx,ts,jsx,js}`.
 */
export function discoverMdxComponentModules(config: ResolvedQuireConfig): readonly string[] {
  const result: string[] = [];
  const pushUnique = (modulePath: string): void => {
    const resolved = path.isAbsolute(modulePath)
      ? modulePath
      : path.resolve(config.rootDir, modulePath);
    if (!result.includes(resolved)) {
      result.push(resolved);
    }
  };

  for (const modulePath of config.mdx.componentModules) {
    if (config.mdx.components !== undefined && modulePath === config.mdx.components) {
      continue;
    }
    pushUnique(modulePath);
  }
  for (const plugin of config.plugins) {
    if (plugin.mdxComponents !== undefined) {
      pushUnique(plugin.mdxComponents);
    }
  }
  if (config.theme.components !== undefined) {
    pushUnique(config.theme.components);
  }
  if (config.mdx.components !== undefined) {
    pushUnique(config.mdx.components);
    return result;
  }
  const discovered = findFirstExisting(
    PAGE_EXTENSIONS.map((ext) => path.join(config.rootDir, 'src', 'mdx', `components${ext}`)),
  );
  if (discovered !== undefined) {
    pushUnique(discovered);
  }
  return result;
}

/**
 * Scans `config.pages.dir` for custom pages and parses literal `pageMeta` exports.
 */
export async function discoverCustomPages(config: ResolvedQuireConfig): Promise<ShellPageSpec[]> {
  const pagesDir = path.resolve(config.rootDir, config.pages.dir);
  const relFiles: string[] = [];
  await collectFiles(pagesDir, pagesDir, PAGE_EXTENSIONS, relFiles);
  relFiles.sort(compareStrings);

  const specs: ShellPageSpec[] = [];
  for (const relPath of relFiles) {
    const filePath = path.join(pagesDir, relPath);
    const { routePath, isDynamic, isIndex } = fileStemToRouteSegments(relPath);
    const source = await readFile(filePath, 'utf8');
    const meta = parseStaticPageMeta(source);
    specs.push({
      filePath,
      routePath,
      ...(isDynamic ? { isDynamic: true } : {}),
      ...(isIndex ? { isIndex: true } : {}),
      ...(meta !== undefined ? { meta } : {}),
    });
  }
  return specs;
}

/**
 * Scans `config.server.apiDir` for Web Fetch API route files.
 */
export async function discoverApiRoutes(config: ResolvedQuireConfig): Promise<ShellApiSpec[]> {
  const apiDir = path.resolve(config.rootDir, config.server.apiDir);
  const relFiles: string[] = [];
  await collectFiles(apiDir, apiDir, API_EXTENSIONS, relFiles);
  relFiles.sort(compareStrings);

  return relFiles.map((relPath) => {
    const { routePath, isIndex } = fileStemToRouteSegments(relPath);
    return {
      filePath: path.join(apiDir, relPath),
      routePath: routePath === '/' ? '/api' : `/api${routePath}`,
      ...(isIndex ? { isIndex: true } : {}),
    };
  });
}
