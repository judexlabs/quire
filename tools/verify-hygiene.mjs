#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, '..');

const REQUIRED_ROOT_FILES = ['LICENSE', 'LICENSE-DOCS', 'NOTICE', 'AGENTS.md', 'README.md'];

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.zip',
  '.gz',
  '.pdf',
  '.wasm',
  '.node',
]);

// WHY: Assemble sensitive tokens dynamically so this verifier does not self-trigger on literal strings.
const PRIVATE_CONTROL = ['cur', 'ia'].join('');
const PRIVATE_INQUEST = ['inquest', 'private'].join('-');
const PRIVATE_DOT_GH = ['.github', 'private'].join('-');
const LEGACY_OWNER = ['liting', 'yes'].join('');
const JUDEX_DOMAIN = ['judexlabs', 'com'].join('.');
const PAIRING_FILE = ['mcp-bridge', 'json'].join('.');
const FILE_PARENT = ['file:', '../'].join('');
const USERS_PREFIX = ['/', 'Users', '/'].join('');
const HOME_PREFIX = ['/', 'home', '/'].join('');
const BRAND_SPEC_ID = ['06', 'B'].join('');
const SWITCHER_SYMBOL = ['Ecosystem', 'Switcher'].join('');
const PRESET_TEST_HOST_LITERAL = `['${PRIVATE_CONTROL}', 'judexlabs', 'com'].join('.')`;
const PRIVATE_PKG_SUFFIXES = [
  'core',
  'extension',
  ['inquest', 'core'].join('-'),
  ['inquest', 'extension'].join('-'),
  `${PRIVATE_CONTROL}-[a-z0-9-]+`,
].join('|');

const NEUTRAL_PACKAGE_PREFIXES = [
  'packages/core/',
  'packages/theme/',
  'packages/quire/',
  'packages/adapter-',
];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const TRACKED_PATH_RULES = [
  {
    regex: /(^|\/)\.superpowers(\/|$)/,
    message: 'Tracked .superpowers/ scratch path is forbidden in a public repository.',
  },
  {
    regex: /(^|\/)docs\/superpowers(\/|$)/,
    message: 'Tracked docs/superpowers/ spec path is forbidden in a public repository.',
  },
  {
    regex: /(^|\/)\.quire(\/|$)/,
    message: 'Tracked .quire/ generated shell directory must not be committed.',
  },
  {
    regex: new RegExp(`(^|/)${escapeRegex(PAIRING_FILE)}$`, 'i'),
    message: `Tracked ${PAIRING_FILE} pairing credential file is forbidden.`,
  },
  {
    regex: /(^|\/)\.env(?:\..+)?$/,
    message: 'Tracked .env* file is forbidden (only .env.example is permitted).',
    allow: (relPath) => /(^|\/)\.env\.example$/.test(relPath),
  },
  {
    regex: /(^|\/)\.dev\.vars(?:\..+)?$/,
    message: 'Tracked .dev.vars* file is forbidden (only .dev.vars.example is permitted).',
    allow: (relPath) => /(^|\/)\.dev\.vars\.example$/.test(relPath),
  },
];

const WORKSPACE_REF_RULES = [
  {
    regex: new RegExp(`(?:^|['"\`\\s(=:,])${escapeRegex(FILE_PARENT)}[A-Za-z0-9._-]`),
    message: `Forbidden cross-repo parent workspace reference (${FILE_PARENT}<target>).`,
  },
];

const MANIFEST_WORKSPACE_REF_RULES = [
  {
    regex: new RegExp(escapeRegex(FILE_PARENT)),
    message: `Forbidden parent workspace dependency (${FILE_PARENT}) in manifest/config.`,
  },
];

const PRIVATE_REF_RULES = [
  {
    regex: new RegExp(`(?<![A-Za-z0-9])${escapeRegex(PRIVATE_INQUEST)}(?![A-Za-z0-9])`, 'i'),
    message: `Forbidden reference to private repository (${PRIVATE_INQUEST}).`,
  },
  {
    regex: new RegExp(`(?<![A-Za-z0-9])${escapeRegex(PRIVATE_CONTROL)}(?![A-Za-z0-9])`, 'i'),
    message: `Forbidden reference to private control plane (${PRIVATE_CONTROL}).`,
    allow: (relPath, line) =>
      relPath === 'packages/preset-judex/src/preset-judex.test.tsx' &&
      line.includes(PRESET_TEST_HOST_LITERAL) &&
      line.toLowerCase().split(PRIVATE_CONTROL).length === 2,
  },
  {
    regex: new RegExp(`(?<![A-Za-z0-9])id\\.${escapeRegex(JUDEX_DOMAIN)}(?![A-Za-z0-9])`, 'i'),
    message: `Forbidden reference to internal identity domain (id.${JUDEX_DOMAIN}).`,
  },
  {
    regex: new RegExp(
      `(?<![A-Za-z0-9])${escapeRegex(PRIVATE_CONTROL)}\\.${escapeRegex(JUDEX_DOMAIN)}(?![A-Za-z0-9])`,
      'i',
    ),
    message: `Forbidden reference to internal domain (${PRIVATE_CONTROL}.${JUDEX_DOMAIN}).`,
  },
  {
    regex: new RegExp(escapeRegex(PRIVATE_DOT_GH), 'i'),
    message: `Forbidden reference to private organization repo (${PRIVATE_DOT_GH}).`,
  },
  {
    regex: new RegExp(
      `(?<![A-Za-z0-9])(?:judexlabs|${escapeRegex(LEGACY_OWNER)})/judex(?![A-Za-z0-9])`,
      'i',
    ),
    message: 'Forbidden reference to private judex repository.',
  },
  {
    regex: new RegExp(`(?<![A-Za-z0-9])@judexlabs/(?:${PRIVATE_PKG_SUFFIXES})(?![A-Za-z0-9-])`),
    message: 'Forbidden reference to private @judexlabs package.',
  },
];

const LOCAL_PATH_RULES = [
  {
    regex: new RegExp(`(?<![A-Za-z0-9]:)${escapeRegex(USERS_PREFIX)}[A-Za-z0-9._-]+`),
    message: 'Forbidden local macOS absolute home path.',
  },
  {
    regex: new RegExp(`${escapeRegex(HOME_PREFIX)}[A-Za-z0-9._-]+`),
    message: 'Forbidden local Linux absolute home path.',
  },
  {
    regex: /(?<![A-Za-z0-9])[A-Za-z]:(?:\\+|\/)[A-Za-z0-9._-]/,
    message: 'Forbidden local Windows absolute drive path.',
  },
];

const SECRET_RULES = [
  {
    regex: /(?<![A-Za-z0-9])ghp_[A-Za-z0-9]{20,}(?![A-Za-z0-9])/,
    message: 'Possible GitHub classic personal access token detected.',
  },
  {
    regex: /(?<![A-Za-z0-9])github_pat_[A-Za-z0-9_]{20,}(?![A-Za-z0-9_])/,
    message: 'Possible GitHub fine-grained personal access token detected.',
  },
  {
    regex: /(?<![A-Za-z0-9])AKIA[0-9A-Z]{16}(?![A-Za-z0-9])/,
    message: 'Possible AWS access key ID detected.',
  },
  {
    regex: /(?<![A-Za-z0-9])AIza[0-9A-Za-z_-]{30,}(?![A-Za-z0-9_-])/,
    message: 'Possible Google API key detected.',
  },
  {
    regex: /(?<![A-Za-z0-9_-])sk-[A-Za-z0-9_-]{20,}(?![A-Za-z0-9_-])/,
    message: 'Possible secret API key (sk-...) detected.',
  },
  {
    regex: /(?:pairing[_-]?token|PAIRING_TOKEN)\s*[:=]\s*['"`][A-Za-z0-9_-]{12,}['"`]/,
    message: 'Forbidden hardcoded pairing token literal.',
  },
  {
    regex:
      /-----BEGIN (?:(?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY|(?:RSA |EC |DSA |OPENSSH )?KEY|PGP PRIVATE KEY BLOCK)-----/,
    message: 'Private key block detected.',
  },
];

const NEUTRAL_PACKAGE_RULES = [
  {
    regex: new RegExp(escapeRegex(JUDEX_DOMAIN), 'i'),
    message: `Forbidden ${JUDEX_DOMAIN} reference inside neutral package.`,
    allow: (relPath) => relPath === 'packages/theme/components.json',
  },
  {
    regex: new RegExp(`(?<![A-Za-z0-9])${escapeRegex(SWITCHER_SYMBOL)}(?![A-Za-z0-9])`),
    message: `Forbidden ${SWITCHER_SYMBOL} reference inside neutral package.`,
  },
  {
    regex: new RegExp(`(?<![A-Za-z0-9])${escapeRegex(BRAND_SPEC_ID)}(?![A-Za-z0-9])`),
    message: `Forbidden ${BRAND_SPEC_ID} brand marker inside neutral package.`,
  },
  {
    regex: new RegExp(`(?<![A-Za-z0-9])${escapeRegex(PRIVATE_INQUEST)}(?![A-Za-z0-9])`, 'i'),
    message: `Forbidden ${PRIVATE_INQUEST} reference inside neutral package.`,
  },
  {
    regex: new RegExp(`(?<![A-Za-z0-9])${escapeRegex(PRIVATE_CONTROL)}(?![A-Za-z0-9])`, 'i'),
    message: `Forbidden ${PRIVATE_CONTROL} reference inside neutral package.`,
  },
  {
    regex: new RegExp(`(?<![A-Za-z0-9])id\\.${escapeRegex(JUDEX_DOMAIN)}(?![A-Za-z0-9])`, 'i'),
    message: `Forbidden id.${JUDEX_DOMAIN} reference inside neutral package.`,
  },
];

function listTrackedFiles(rootDir) {
  const output = execFileSync('git', ['ls-files', '-z'], { cwd: rootDir });
  return output
    .toString('utf8')
    .split('\0')
    .filter((entry) => entry.length > 0)
    .sort();
}

function isBinaryFile(relPath, buffer) {
  const ext = path.extname(relPath).toLowerCase();
  if (BINARY_EXTENSIONS.has(ext)) {
    return true;
  }
  return buffer.includes(0);
}

function isManifestOrConfig(relPath) {
  const base = path.posix.basename(relPath);
  return (
    base === 'package.json' ||
    base === 'pnpm-workspace.yaml' ||
    base === 'pnpm-lock.yaml' ||
    base.startsWith('vite.config.') ||
    base.startsWith('tsconfig')
  );
}

function isNeutralPackageFile(relPath) {
  return NEUTRAL_PACKAGE_PREFIXES.some((prefix) => relPath.startsWith(prefix));
}

function scanLines(relPath, lines, rules, violations) {
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    for (const rule of rules) {
      if (rule.allow?.(relPath, line)) {
        continue;
      }
      if (rule.regex.test(line)) {
        violations.push(`${relPath}:${index + 1}: ${rule.message}`);
      }
    }
  }
}

/**
 * Verifies public-repository hygiene across required root files and all git-tracked files.
 */
export function verifyHygiene(rootDir = REPO_ROOT) {
  const violations = [];

  for (const required of REQUIRED_ROOT_FILES) {
    const absPath = path.join(rootDir, required);
    if (!existsSync(absPath) || !lstatSync(absPath).isFile()) {
      violations.push(`Missing required root file: ${required}`);
    }
  }

  const trackedFiles = listTrackedFiles(rootDir);

  for (const relPath of trackedFiles) {
    for (const rule of TRACKED_PATH_RULES) {
      if (rule.regex.test(relPath) && !rule.allow?.(relPath, relPath)) {
        violations.push(`${relPath}: ${rule.message}`);
      }
    }

    const absPath = path.join(rootDir, relPath);
    let fileStat;
    try {
      fileStat = lstatSync(absPath);
    } catch {
      continue;
    }
    if (fileStat.isSymbolicLink()) {
      violations.push(`${relPath}: Tracked symbolic links are forbidden in public hygiene checks.`);
      continue;
    }
    if (!fileStat.isFile()) {
      continue;
    }

    const buffer = readFileSync(absPath);
    if (isBinaryFile(relPath, buffer)) {
      continue;
    }

    const lines = buffer.toString('utf8').split(/\r?\n/);

    scanLines(relPath, lines, WORKSPACE_REF_RULES, violations);
    if (isManifestOrConfig(relPath)) {
      scanLines(relPath, lines, MANIFEST_WORKSPACE_REF_RULES, violations);
    }

    scanLines(relPath, lines, PRIVATE_REF_RULES, violations);
    scanLines(relPath, lines, LOCAL_PATH_RULES, violations);
    scanLines(relPath, lines, SECRET_RULES, violations);

    if (isNeutralPackageFile(relPath)) {
      scanLines(relPath, lines, NEUTRAL_PACKAGE_RULES, violations);
    }
  }

  return {
    ok: violations.length === 0,
    checkedFiles: trackedFiles.length,
    violations,
  };
}

const entryHref =
  process.argv[1] !== undefined ? pathToFileURL(path.resolve(process.argv[1])).href : '';
if (entryHref === import.meta.url) {
  const result = verifyHygiene();
  if (!result.ok) {
    process.stderr.write(
      `Public hygiene verification failed (${result.violations.length} violation(s)):\n`,
    );
    for (const violation of result.violations) {
      process.stderr.write(`  - ${violation}\n`);
    }
    process.exitCode = 1;
  } else {
    process.stdout.write(
      `Public hygiene verification passed (${result.checkedFiles} tracked files checked).\n`,
    );
  }
}
