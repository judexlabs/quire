import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { CheckDiagnostic, QuireCheckContext, QuireCheckHook } from '@judexlabs/quire/core';

export const JUDEX_HYGIENE_CODE = 'JUDEX-HYGIENE-001';

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  '.quire',
  '.output',
  '.wrangler',
  '.tanstack',
  '.worktrees',
]);

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.jsonc',
  '.md',
  '.mdx',
  '.txt',
  '.css',
  '.html',
  '.svg',
  '.yml',
  '.yaml',
  '.toml',
]);

const MAX_SCAN_BYTES = 2 * 1024 * 1024;

interface PathRule {
  readonly regex: RegExp;
  readonly message: string;
  readonly allow?: (relPath: string) => boolean;
}

interface ContentRule {
  readonly regex: RegExp;
  readonly message: string;
}

// WHY: Assemble sensitive literals dynamically so this public module never self-triggers hygiene guards.
const PRIVATE_CONTROL = ['cur', 'ia'].join('');
const PRIVATE_INQUEST = ['inquest', 'private'].join('-');
const PRIVATE_DOT_GH = ['.github', 'private'].join('-');
const LEGACY_OWNER = ['liting', 'yes'].join('');
const JUDEX_DOMAIN = ['judexlabs', 'com'].join('.');
const PAIRING_FILE = ['mcp-bridge', 'json'].join('.');
const FILE_PARENT = ['file:', '../'].join('');
const USERS_PREFIX = ['/', 'Users', '/'].join('');
const HOME_PREFIX = ['/', 'home', '/'].join('');
const WIN_USERS_PREFIX = ['C:\\', 'Users', '\\'].join('');
const PLACEHOLDER_USER =
  '(?!(?:<user>|<username>|your-user|username|alice|bob|example)[\\\\/])[a-zA-Z0-9._-]+';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const FORBIDDEN_PATH_RULES: readonly PathRule[] = [
  {
    regex: /(^|\/)\.superpowers(\/|$)/,
    message: 'Internal scratch directory (.superpowers/) must not exist in a public repository.',
  },
  {
    regex: /(^|\/)docs\/superpowers(\/|$)/,
    message: 'Internal specs directory (docs/superpowers/) must not exist in a public repository.',
  },
  {
    regex: new RegExp(`(^|/)${escapeRegex(PAIRING_FILE)}$`, 'i'),
    message: `Local pairing credential file (${PAIRING_FILE}) must not exist in a public repository.`,
  },
  {
    regex: /(^|\/)\.env(?:\..+)?$/,
    message: 'Environment file (.env*) must not exist in a public repository.',
    allow: (relPath) => /(^|\/)\.env\.example$/.test(relPath),
  },
  {
    regex: /(^|\/)\.dev\.vars(?:\..+)?$/,
    message: 'Wrangler secrets file (.dev.vars*) must not exist in a public repository.',
    allow: (relPath) => /(^|\/)\.dev\.vars\.example$/.test(relPath),
  },
];

const PRIVATE_REPO_GROUP = `(?:judex|${escapeRegex(PRIVATE_CONTROL)}|${escapeRegex(PRIVATE_DOT_GH)}|${escapeRegex(PRIVATE_INQUEST)})`;

const FORBIDDEN_CONTENT_RULES: readonly ContentRule[] = [
  {
    regex: new RegExp(`(?:^|['"\`\\s])${escapeRegex(FILE_PARENT)}[a-zA-Z0-9._-]`),
    message: `Forbidden parent-directory dependency (${FILE_PARENT}<target>).`,
  },
  {
    regex: new RegExp(`\\.\\./${PRIVATE_REPO_GROUP}\\b`, 'i'),
    message: 'Forbidden relative reference to a private sibling repository.',
  },
  {
    regex: new RegExp(`\\bjudexlabs/${PRIVATE_REPO_GROUP}\\b`, 'i'),
    message: 'Forbidden reference to a private Judex Labs repository.',
  },
  {
    regex: new RegExp(`\\b${escapeRegex(LEGACY_OWNER)}/judex\\b`, 'i'),
    message: 'Forbidden reference to a legacy private repository.',
  },
  {
    regex: new RegExp(
      `@judexlabs/(?:core|extension|inquest-core|inquest-extension|${escapeRegex(PRIVATE_CONTROL)}-[a-z0-9-]+)\\b`,
    ),
    message: 'Forbidden reference to a private @judexlabs package.',
  },
  {
    regex: new RegExp(
      `\\b(?:${escapeRegex(PRIVATE_CONTROL)}|id)\\.${escapeRegex(JUDEX_DOMAIN)}\\b`,
      'i',
    ),
    message: 'Forbidden reference to an internal Judex Labs domain.',
  },
  {
    regex: new RegExp(`\\b${escapeRegex(PAIRING_FILE)}\\b`, 'i'),
    message: `Forbidden pairing credential reference (${PAIRING_FILE}).`,
  },
  {
    regex: /(?:pairing[_-]?token|PAIRING_TOKEN)\s*[:=]\s*['"`][A-Za-z0-9_-]{12,}['"`]/,
    message: 'Forbidden hardcoded pairing token literal.',
  },
  {
    regex: new RegExp(
      `(?:${escapeRegex(USERS_PREFIX)}|${escapeRegex(HOME_PREFIX)}|${escapeRegex(WIN_USERS_PREFIX)})${PLACEHOLDER_USER}[\\\\/]`,
    ),
    message: 'Forbidden machine-specific absolute home path.',
  },
];

function isScannableFile(fileName: string): boolean {
  if (fileName.startsWith('.env') || fileName.startsWith('.dev.vars')) {
    return true;
  }
  return TEXT_EXTENSIONS.has(path.extname(fileName).toLowerCase());
}

async function scanDirectory(
  rootDir: string,
  currentDir: string,
  diagnostics: CheckDiagnostic[],
): Promise<void> {
  const entries = await readdir(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    const relPath = path.relative(rootDir, fullPath).split(path.sep).join('/');

    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) {
        continue;
      }
      let blockedDir = false;
      for (const rule of FORBIDDEN_PATH_RULES) {
        if (rule.regex.test(`${relPath}/`) && !rule.allow?.(relPath)) {
          diagnostics.push({
            code: JUDEX_HYGIENE_CODE,
            severity: 'error',
            file: relPath,
            message: rule.message,
          });
          blockedDir = true;
        }
      }
      if (!blockedDir) {
        await scanDirectory(rootDir, fullPath, diagnostics);
      }
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    let blockedByPath = false;
    for (const rule of FORBIDDEN_PATH_RULES) {
      if (rule.regex.test(relPath) && !rule.allow?.(relPath)) {
        diagnostics.push({
          code: JUDEX_HYGIENE_CODE,
          severity: 'error',
          file: relPath,
          message: rule.message,
        });
        blockedByPath = true;
      }
    }

    if (blockedByPath || !isScannableFile(entry.name)) {
      continue;
    }

    const fileStat = await stat(fullPath);
    if (fileStat.size > MAX_SCAN_BYTES) {
      continue;
    }

    const content = await readFile(fullPath, 'utf8');
    const lines = content.split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index] ?? '';
      for (const rule of FORBIDDEN_CONTENT_RULES) {
        if (rule.regex.test(line)) {
          diagnostics.push({
            code: JUDEX_HYGIENE_CODE,
            severity: 'error',
            file: relPath,
            line: index + 1,
            message: rule.message,
          });
        }
      }
    }
  }
}

/**
 * Scans a repository root during the `source` check phase for private repo names,
 * internal domains, pairing credentials, env files, `file:../` links, and local home paths.
 */
export async function runJudexHygieneChecks(
  context: QuireCheckContext,
): Promise<readonly CheckDiagnostic[]> {
  if (context.phase !== 'source') {
    return [];
  }
  const diagnostics: CheckDiagnostic[] = [];
  await scanDirectory(context.rootDir, context.rootDir, diagnostics);
  return diagnostics;
}

/**
 * Creates the Judex Labs public-repository hygiene `QuireCheckHook`.
 */
export function createJudexHygieneCheck(): QuireCheckHook {
  return runJudexHygieneChecks;
}
