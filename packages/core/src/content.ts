import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import { resolveLocaleDir, toLocalizedPath, toMarkdownMirrorPath } from './i18n.ts';
import type { CheckDiagnostic, ResolvedQuireConfig } from './types.ts';

export interface DocRecord {
  readonly locale: string;
  readonly slug: string;
  readonly routePath: string;
  readonly markdownPath: string;
  readonly filePath: string;
  readonly title: string;
  readonly description: string;
  readonly order?: number;
  readonly sidebarLabel?: string;
  readonly frontmatter: Readonly<Record<string, unknown>>;
  readonly rawSource: string;
  readonly body: string;
}

export interface ScanDocsResult {
  readonly docs: readonly DocRecord[];
  readonly diagnostics: readonly CheckDiagnostic[];
}

const baseFrontmatterSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  order: z.number().finite().optional(),
  sidebarLabel: z.string().min(1).optional(),
});

const FRONTMATTER_PATTERN = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toPosixRelative(rootDir: string, absPath: string): string {
  return path.relative(rootDir, absPath).split(path.sep).join('/');
}

function isDocFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith('.md') || lower.endsWith('.mdx');
}

function compareStrings(left: string, right: string): number {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

function stripBom(input: string): string {
  return input.startsWith('\uFEFF') ? input.slice(1) : input;
}

function extractFrontmatter(rawSource: string): {
  readonly yamlText: string | undefined;
  readonly body: string;
} {
  const clean = stripBom(rawSource);
  const match = FRONTMATTER_PATTERN.exec(clean);
  if (match === null) {
    return { yamlText: undefined, body: clean };
  }
  return {
    yamlText: match[1] ?? '',
    body: clean.slice(match[0].length),
  };
}

function deriveSlugInfo(relPath: string): { readonly slug: string; readonly isIndex: boolean } {
  const withoutExt = relPath.replace(/\.(mdx|md)$/i, '');
  const segments = withoutExt.split('/').filter((segment) => segment.length > 0);
  const last = segments.at(-1);
  if (last === 'index') {
    return {
      slug: segments.slice(0, -1).join('/'),
      isIndex: true,
    };
  }
  return {
    slug: segments.join('/'),
    isIndex: false,
  };
}

function buildRouteAndMirrorPaths(
  slug: string,
  isIndex: boolean,
  locale: string,
  config: ResolvedQuireConfig,
): { readonly routePath: string; readonly markdownPath: string } {
  const basePath = config.docs.basePath === '/' ? '' : config.docs.basePath;
  const rawRoute =
    slug.length === 0 ? (basePath.length === 0 ? '/' : basePath) : `${basePath}/${slug}`;
  const routePath = toLocalizedPath(rawRoute, locale, config);
  const unslashed = routePath.length > 1 ? routePath.replace(/\/+$/, '') || '/' : routePath;
  const mirrorInput = isIndex
    ? unslashed === '/'
      ? '/'
      : `${unslashed}/`
    : unslashed === '/'
      ? '/index.md'
      : `${unslashed}.md`;
  return {
    routePath,
    markdownPath: toMarkdownMirrorPath(mirrorInput),
  };
}

async function collectMarkdownFiles(
  currentDir: string,
  rootLocaleDir: string,
  excludedDirs: ReadonlySet<string>,
  out: string[],
): Promise<boolean> {
  let entries: import('node:fs').Dirent[];
  try {
    entries = await readdir(currentDir, { withFileTypes: true });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }

  entries.sort((left, right) => compareStrings(left.name, right.name));
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') {
      continue;
    }
    const absPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      if (excludedDirs.has(path.resolve(absPath))) {
        continue;
      }
      await collectMarkdownFiles(absPath, rootLocaleDir, excludedDirs, out);
      continue;
    }
    if (entry.isFile() && isDocFile(entry.name)) {
      const relPath = path.relative(rootLocaleDir, absPath).split(path.sep).join('/');
      out.push(relPath);
    }
  }
  return true;
}

function validateFrontmatter(
  rawYaml: string | undefined,
  relFile: string,
  config: ResolvedQuireConfig,
):
  | {
      readonly ok: true;
      readonly title: string;
      readonly description: string;
      readonly order?: number;
      readonly sidebarLabel?: string;
      readonly frontmatter: Record<string, unknown>;
    }
  | { readonly ok: false; readonly diagnostics: readonly CheckDiagnostic[] } {
  if (rawYaml === undefined) {
    return {
      ok: false,
      diagnostics: [
        {
          code: 'QUIRE-CNT-002',
          severity: 'error',
          file: relFile,
          line: 1,
          message: 'Missing YAML frontmatter block.',
          hint: 'Add a leading --- block containing at least title and description.',
        },
      ],
    };
  }

  let parsed: unknown;
  try {
    parsed = parseYaml(rawYaml);
  } catch (error) {
    return {
      ok: false,
      diagnostics: [
        {
          code: 'QUIRE-CNT-002',
          severity: 'error',
          file: relFile,
          line: 1,
          message: `Invalid YAML frontmatter: ${error instanceof Error ? error.message : String(error)}`,
        },
      ],
    };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      diagnostics: [
        {
          code: 'QUIRE-CNT-002',
          severity: 'error',
          file: relFile,
          line: 1,
          message: 'Frontmatter must be a YAML object mapping keys to values.',
        },
      ],
    };
  }

  const diagnostics: CheckDiagnostic[] = [];
  const baseResult = baseFrontmatterSchema.safeParse(parsed);
  if (!baseResult.success) {
    for (const issue of baseResult.error.issues) {
      diagnostics.push({
        code: 'QUIRE-CNT-003',
        severity: 'error',
        file: relFile,
        line: 1,
        message: `Frontmatter ${issue.path.join('.') || 'root'}: ${issue.message}`,
      });
    }
  }

  let mergedFrontmatter: Record<string, unknown> = { ...parsed };
  if (config.docs.frontmatterSchema !== undefined) {
    const customResult = config.docs.frontmatterSchema.safeParse(parsed);
    if (!customResult.success) {
      for (const issue of customResult.error.issues) {
        diagnostics.push({
          code: 'QUIRE-CNT-003',
          severity: 'error',
          file: relFile,
          line: 1,
          message: `Custom frontmatter ${issue.path.join('.') || 'root'}: ${issue.message}`,
        });
      }
    } else if (isRecord(customResult.data)) {
      mergedFrontmatter = { ...parsed, ...customResult.data };
    }
  }

  if (!baseResult.success || diagnostics.length > 0) {
    return { ok: false, diagnostics };
  }

  return {
    ok: true,
    title: baseResult.data.title,
    description: baseResult.data.description,
    ...(baseResult.data.order !== undefined ? { order: baseResult.data.order } : {}),
    ...(baseResult.data.sidebarLabel !== undefined
      ? { sidebarLabel: baseResult.data.sidebarLabel }
      : {}),
    frontmatter: mergedFrontmatter,
  };
}

/**
 * Scans documentation `.md` and `.mdx` files across all configured locales, validates
 * frontmatter, and derives collision-free route and Markdown mirror paths.
 */
export async function scanDocs(config: ResolvedQuireConfig): Promise<ScanDocsResult> {
  const locales = config.i18n ? Object.keys(config.i18n.locales) : ['en'];
  const localeDirs = locales.map((locale) => ({
    locale,
    absDir: path.resolve(config.rootDir, resolveLocaleDir(config, locale)),
  }));

  const docs: DocRecord[] = [];
  const diagnostics: CheckDiagnostic[] = [];
  const seenRoutes = new Map<string, string>();

  for (const { locale, absDir } of localeDirs) {
    const excludedDirs = new Set<string>();
    for (const other of localeDirs) {
      if (other.locale !== locale && other.absDir.startsWith(`${absDir}${path.sep}`)) {
        excludedDirs.add(other.absDir);
      }
    }

    const relFiles: string[] = [];
    const exists = await collectMarkdownFiles(absDir, absDir, excludedDirs, relFiles);
    if (!exists) {
      diagnostics.push({
        code: 'QUIRE-CNT-001',
        severity: 'warning',
        file: toPosixRelative(config.rootDir, absDir),
        message: `Docs directory for locale "${locale}" does not exist.`,
      });
      continue;
    }

    relFiles.sort(compareStrings);
    for (const relPath of relFiles) {
      const absPath = path.join(absDir, relPath);
      const relFile = toPosixRelative(config.rootDir, absPath);
      const rawSource = stripBom(await readFile(absPath, 'utf8'));
      const { yamlText, body } = extractFrontmatter(rawSource);
      const validated = validateFrontmatter(yamlText, relFile, config);
      if (!validated.ok) {
        diagnostics.push(...validated.diagnostics);
        continue;
      }

      const { slug, isIndex } = deriveSlugInfo(relPath);
      const { routePath, markdownPath } = buildRouteAndMirrorPaths(slug, isIndex, locale, config);
      const previousFile = seenRoutes.get(routePath);
      if (previousFile !== undefined) {
        diagnostics.push({
          code: 'QUIRE-CNT-004',
          severity: 'error',
          file: relFile,
          line: 1,
          message: `Duplicate route "${routePath}" collides with ${previousFile}.`,
        });
        continue;
      }
      seenRoutes.set(routePath, relFile);

      docs.push({
        locale,
        slug,
        routePath,
        markdownPath,
        filePath: absPath,
        title: validated.title,
        description: validated.description,
        ...(validated.order !== undefined ? { order: validated.order } : {}),
        ...(validated.sidebarLabel !== undefined ? { sidebarLabel: validated.sidebarLabel } : {}),
        frontmatter: validated.frontmatter,
        rawSource,
        body,
      });
    }
  }

  docs.sort(
    (left, right) =>
      compareStrings(left.locale, right.locale) || compareStrings(left.routePath, right.routePath),
  );

  return { docs, diagnostics };
}
