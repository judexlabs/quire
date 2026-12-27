import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { QuirePlugin } from '@judexlabs/quire/core';
import {
  ECOSYSTEM_CATALOG_URL,
  STATIC_ECOSYSTEM_CATALOG,
  resolveEcosystemHref,
  resolveOrgHomeHref,
  validateEcosystemCatalog,
} from './catalog.ts';
import type {
  EcosystemCatalog,
  EcosystemGroup,
  EcosystemGroupId,
  EcosystemLocale,
  EcosystemLocalizedText,
  EcosystemProductItem,
} from './catalog-types.ts';
import { JUDEX_DEFAULT_SECURITY_HEADERS, buildJudexCloudflareHeaders } from './headers.ts';
import {
  JUDEX_HYGIENE_CODE,
  createJudexHygieneCheck,
  runJudexHygieneChecks,
} from './hygiene-check.ts';
import { DEFAULT_ORG_HOME_URL, type JudexSlotOptions } from './slots/judex-slot-options.ts';

export type JudexPresetOptions = JudexSlotOptions;

function resolveCurrentDir(): string {
  return path.dirname(fileURLToPath(import.meta.url));
}

function resolveThemeSlotsModule(): string {
  const currentDir = resolveCurrentDir();
  const candidates = [
    path.join(currentDir, 'slots', 'index.js'),
    path.join(currentDir, 'slots', 'index.tsx'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0] ?? path.join(currentDir, 'slots', 'index.js');
}

function resolveTailwindSourceDir(): string {
  const currentDir = resolveCurrentDir();
  const pkgSrcDir = path.resolve(currentDir, '..', 'src');
  return existsSync(pkgSrcDir) ? pkgSrcDir : currentDir;
}

/**
 * Configures a Quire site as an official Judex Labs documentation portal using
 * only Quire's public `QuirePlugin` API: slot branding, EcosystemSwitcher Tailwind
 * sources, default Cloudflare `_headers` rules, and public-repo hygiene checks.
 */
export function judexPreset(options: JudexPresetOptions): QuirePlugin {
  const orgHomeUrl = options.orgHomeUrl ?? DEFAULT_ORG_HOME_URL;
  const slotPayload: JudexSlotOptions = {
    product: options.product,
    repoUrl: options.repoUrl,
    orgHomeUrl,
    ...(options.charterUrl !== undefined ? { charterUrl: options.charterUrl } : {}),
    ...(options.catalogUrl !== undefined ? { catalogUrl: options.catalogUrl } : {}),
  };

  return {
    name: '@judexlabs/quire-preset-judex',
    config: {
      theme: {
        slotOptions: {
          judex: slotPayload,
        },
      },
      server: {
        securityHeaders: true,
      },
    },
    themeSlots: resolveThemeSlotsModule(),
    tailwindSources: [resolveTailwindSourceDir()],
    checks: [createJudexHygieneCheck()],
    afterBuild: async ({ rootDir, outDir, config }) => {
      const staticOutDir =
        config.output === 'static'
          ? outDir
          : path.resolve(rootDir, config.adapter?.staticOutDir ?? path.join('dist', 'client'));
      const headersPath = path.join(staticOutDir, '_headers');
      if (existsSync(headersPath)) {
        return;
      }
      await mkdir(staticOutDir, { recursive: true });
      await writeFile(headersPath, buildJudexCloudflareHeaders(config.site.base), 'utf8');
    },
  };
}

export {
  ECOSYSTEM_CATALOG_URL,
  JUDEX_DEFAULT_SECURITY_HEADERS,
  JUDEX_HYGIENE_CODE,
  STATIC_ECOSYSTEM_CATALOG,
  buildJudexCloudflareHeaders,
  createJudexHygieneCheck,
  resolveEcosystemHref,
  resolveOrgHomeHref,
  runJudexHygieneChecks,
  validateEcosystemCatalog,
  type EcosystemCatalog,
  type EcosystemGroup,
  type EcosystemGroupId,
  type EcosystemLocale,
  type EcosystemLocalizedText,
  type EcosystemProductItem,
  type JudexSlotOptions,
};
