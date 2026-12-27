import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { CheckDiagnostic, QuireCheckHook, ResolvedQuireConfig } from '@judexlabs/quire-core';

const MIN_COMPATIBILITY_DATE = '2026-08-04';
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function stripJsonc(source: string): string {
  let out = '';
  let inString = false;
  let lastSigIndex = -1;
  let i = 0;

  while (i < source.length) {
    const ch = source[i] ?? '';
    const next = source[i + 1] ?? '';

    if (inString) {
      out += ch;
      if (ch === '\\') {
        out += next;
        i += 2;
        continue;
      }
      if (ch === '"') {
        inString = false;
        lastSigIndex = out.length - 1;
      }
      i += 1;
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < source.length && source[i] !== '\n') {
        i += 1;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        i += 1;
      }
      i += 2;
      continue;
    }

    if ((ch === '}' || ch === ']') && lastSigIndex >= 0 && out[lastSigIndex] === ',') {
      out = out.slice(0, lastSigIndex) + out.slice(lastSigIndex + 1);
      lastSigIndex = -1;
    }

    out += ch;
    if (ch !== ' ' && ch !== '\t' && ch !== '\r' && ch !== '\n') {
      lastSigIndex = out.length - 1;
    }
    i += 1;
  }

  return out;
}

function isValidCalendarDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) {
    return false;
  }
  const [yearRaw, monthRaw, dayRaw] = value.split('-');
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  const day = Number(dayRaw);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function matchesWorkerFirst(pattern: string, target: string): boolean {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*');
  return new RegExp(`^${escaped}$`).test(target);
}

function getProbeSamples(required: string): readonly string[] {
  if (required === '/*') {
    return ['/', '/sample', '/docs/sample'];
  }
  if (required.endsWith('/*')) {
    return [`${required.slice(0, -1)}sample`];
  }
  return [required];
}

function isCoveredByWorkerFirst(patterns: readonly string[], required: string): boolean {
  const positive: string[] = [];
  const negative: string[] = [];
  for (const pattern of patterns) {
    if (pattern.startsWith('!')) {
      const excluded = pattern.slice(1);
      if (excluded.length > 0) {
        negative.push(excluded);
      }
    } else {
      positive.push(pattern);
    }
  }
  if (positive.length === 0) {
    return false;
  }
  const samples = getProbeSamples(required);
  return samples.every(
    (sample) =>
      positive.some((pattern) => pattern === required || matchesWorkerFirst(pattern, sample)) &&
      !negative.some((pattern) => matchesWorkerFirst(pattern, sample)),
  );
}

function normalizeDocsBase(basePath: string): string {
  const trimmed = basePath.trim();
  if (trimmed === '' || trimmed === '/') {
    return '/';
  }
  return `/${trimmed.replace(/^\/+|\/+$/g, '')}`;
}

function normalizeBasePrefix(base: string): string {
  const trimmed = base.trim();
  if (trimmed === '' || trimmed === '/') {
    return '';
  }
  return `/${trimmed.replace(/^\/+|\/+$/g, '')}`;
}

function prefixWithBase(routePath: string, basePrefix: string): string {
  if (basePrefix.length === 0) {
    return routePath;
  }
  return routePath === '/' ? basePrefix : `${basePrefix}${routePath}`;
}

function collectRequiredWorkerFirstRoutes(config: ResolvedQuireConfig): string[] {
  const basePrefix = normalizeBasePrefix(config.site.base);
  const required = new Set<string>([prefixWithBase('/api/*', basePrefix)]);
  if (config.server.mcp.enabled) {
    required.add(prefixWithBase(config.server.mcp.path, basePrefix));
  }
  for (const redirect of config.server.redirects) {
    const cleanFrom = normalizeDocsBase(redirect.from);
    required.add(prefixWithBase(cleanFrom, basePrefix));
  }
  if (config.server.markdownNegotiation) {
    const base = normalizeDocsBase(config.docs.basePath);
    if (base === '/') {
      if (basePrefix.length === 0) {
        required.add('/*');
      } else {
        required.add(basePrefix);
        required.add(`${basePrefix}/*`);
      }
    } else {
      const prefixedBase = prefixWithBase(base, basePrefix);
      required.add(prefixedBase);
      required.add(`${prefixedBase}/*`);
      if (config.i18n) {
        for (const locale of Object.keys(config.i18n.locales)) {
          if (locale === config.i18n.defaultLocale) {
            continue;
          }
          const localizedBase = prefixWithBase(`/${locale}${base}`, basePrefix);
          required.add(localizedBase);
          required.add(`${localizedBase}/*`);
        }
      }
    }
  }
  return [...required];
}

function makeDiagnostic(file: string, message: string, hint: string): CheckDiagnostic {
  return {
    code: 'QUIRE-CF-001',
    severity: 'error',
    file,
    message,
    hint,
  };
}

/**
 * Validates a `wrangler.jsonc` / `wrangler.json` document against Quire's
 * Cloudflare Workers requirements, emitting `QUIRE-CF-001` diagnostics on gaps.
 */
export function validateWranglerConfig(
  rawJsonc: string,
  config: ResolvedQuireConfig,
  file = 'wrangler.jsonc',
): readonly CheckDiagnostic[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonc(rawJsonc));
  } catch (error) {
    return [
      makeDiagnostic(
        file,
        `Failed to parse ${file}: ${error instanceof Error ? error.message : String(error)}`,
        'Fix syntax errors in the Wrangler configuration file.',
      ),
    ];
  }

  if (!isRecord(parsed)) {
    return [
      makeDiagnostic(
        file,
        `${file} must be a JSON object.`,
        'Define a valid Wrangler config object.',
      ),
    ];
  }

  const diagnostics: CheckDiagnostic[] = [];
  const compatibilityDate = parsed['compatibility_date'];
  if (
    typeof compatibilityDate !== 'string' ||
    !isValidCalendarDate(compatibilityDate) ||
    compatibilityDate < MIN_COMPATIBILITY_DATE
  ) {
    diagnostics.push(
      makeDiagnostic(
        file,
        `compatibility_date must be >= "${MIN_COMPATIBILITY_DATE}" (received ${JSON.stringify(compatibilityDate)}).`,
        `Set "compatibility_date" to "${MIN_COMPATIBILITY_DATE}" or newer.`,
      ),
    );
  }

  const flags = parsed['compatibility_flags'];
  if (!Array.isArray(flags) || !flags.includes('nodejs_compat')) {
    diagnostics.push(
      makeDiagnostic(
        file,
        'compatibility_flags must include "nodejs_compat".',
        'Add "nodejs_compat" to compatibility_flags in wrangler.jsonc.',
      ),
    );
  }

  const assets = parsed['assets'];
  if (!isRecord(assets)) {
    diagnostics.push(
      makeDiagnostic(
        file,
        'Missing "assets" configuration block in wrangler.jsonc.',
        'Configure assets with not_found_handling, html_handling, and run_worker_first.',
      ),
    );
    return diagnostics;
  }

  if (assets['not_found_handling'] !== '404-page') {
    diagnostics.push(
      makeDiagnostic(
        file,
        `assets.not_found_handling must be "404-page" (received ${JSON.stringify(assets['not_found_handling'])}).`,
        'Set assets.not_found_handling to "404-page".',
      ),
    );
  }

  if (assets['html_handling'] !== 'drop-trailing-slash') {
    diagnostics.push(
      makeDiagnostic(
        file,
        `assets.html_handling must be "drop-trailing-slash" (received ${JSON.stringify(assets['html_handling'])}).`,
        'Set assets.html_handling to "drop-trailing-slash".',
      ),
    );
  }

  const runWorkerFirst = assets['run_worker_first'];
  if (runWorkerFirst !== true) {
    const patterns = Array.isArray(runWorkerFirst)
      ? runWorkerFirst.filter((item): item is string => typeof item === 'string')
      : [];
    for (const required of collectRequiredWorkerFirstRoutes(config)) {
      if (!isCoveredByWorkerFirst(patterns, required)) {
        diagnostics.push(
          makeDiagnostic(
            file,
            `assets.run_worker_first must cover "${required}" so requests reach the Worker before static assets.`,
            `Add "${required}" (or "/*") to assets.run_worker_first.`,
          ),
        );
      }
    }
  }

  return diagnostics;
}

/**
 * Builds the `QuireCheckHook` validating `wrangler.jsonc` (or `options.configPath`)
 * during the `source` check phase.
 */
export function createWranglerCheckHook(configPath?: string): QuireCheckHook {
  return async ({ rootDir, config, phase }) => {
    if (phase !== 'source') {
      return [];
    }
    const targetPath = path.resolve(rootDir, configPath ?? 'wrangler.jsonc');
    const relFile =
      path.relative(rootDir, targetPath).split(path.sep).join('/') || 'wrangler.jsonc';
    let raw: string;
    try {
      raw = await readFile(targetPath, 'utf8');
    } catch {
      return [
        makeDiagnostic(
          relFile,
          `Missing Wrangler configuration file "${relFile}".`,
          'Create wrangler.jsonc with compatibility_date, nodejs_compat, and assets settings.',
        ),
      ];
    }
    return validateWranglerConfig(raw, config, relFile);
  };
}
