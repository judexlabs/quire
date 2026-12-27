import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { QuireAdapter } from '@judexlabs/quire/core';
import { nitro, type NitroPluginConfig } from 'nitro/vite';

export interface VercelAdapterOptions {
  readonly outputDir?: string;
  readonly nitro?: Omit<NitroPluginConfig, 'preset'>;
}

interface VercelRouteEntry {
  readonly handle?: string;
  readonly src?: string;
  readonly dest?: string;
  readonly has?: readonly Readonly<Record<string, string>>[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const ACCEPT_MARKDOWN_PATTERN =
  '(?:^|,)\\s*text/markdown(?:\\s*;(?!\\s*q\\s*=\\s*0(?:\\.0+)?(?:\\s*[,;]|$))[^,;]*)*(?=\\s*(?:,|$))';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeBasePrefix(siteBase: string): string {
  const trimmed = siteBase.trim();
  if (trimmed === '' || trimmed === '/') {
    return '';
  }
  return `/${trimmed.replace(/^\/+|\/+$/g, '')}`;
}

function buildMarkdownNegotiationRoute(siteBase: string): VercelRouteEntry {
  const basePrefix = normalizeBasePrefix(siteBase);
  const src =
    basePrefix.length === 0
      ? '^/(?!assets/|pagefind/|_vercel/)(.*)$'
      : `^${escapeRegex(basePrefix)}(?:/(?!assets/|pagefind/|_vercel/)(.*))?$`;
  return {
    src,
    has: [{ type: 'header', key: 'accept', value: ACCEPT_MARKDOWN_PATTERN }],
    dest: '/__server',
  };
}

async function ensureMarkdownNegotiationRoute(configPath: string, siteBase: string): Promise<void> {
  if (!existsSync(configPath)) {
    return;
  }
  const parsed: unknown = JSON.parse(await readFile(configPath, 'utf8'));
  if (!isRecord(parsed) || !Array.isArray(parsed['routes'])) {
    return;
  }
  const routes = parsed['routes'] as unknown[];
  const alreadyPresent = routes.some(
    (route) =>
      isRecord(route) &&
      route['dest'] === '/__server' &&
      Array.isArray(route['has']) &&
      route['has'].some(
        (cond) =>
          isRecord(cond) &&
          cond['type'] === 'header' &&
          cond['key'] === 'accept' &&
          typeof cond['value'] === 'string' &&
          cond['value'].includes('text/markdown'),
      ),
  );
  if (alreadyPresent) {
    return;
  }
  const markdownRoute = buildMarkdownNegotiationRoute(siteBase);
  const fsIndex = routes.findIndex((route) => isRecord(route) && route['handle'] === 'filesystem');
  if (fsIndex >= 0) {
    routes.splice(fsIndex, 0, markdownRoute);
  } else {
    routes.unshift(markdownRoute);
  }
  await writeFile(configPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
}

/**
 * Creates the Vercel Build Output API v3 adapter powered by Nitro (`preset: 'vercel'`),
 * writing static AI/SEO/Pagefind artifacts directly into `.vercel/output/static` and
 * inserting a header-conditioned `Accept: text/markdown` route ahead of `{ handle: 'filesystem' }`
 * when `server.markdownNegotiation` is enabled.
 */
export function vercelAdapter(options?: VercelAdapterOptions): QuireAdapter {
  const outputDir = options?.outputDir ?? '.vercel/output';
  const staticOutDir = path.posix.join(outputDir.split(path.sep).join('/'), 'static');
  return {
    name: '@judexlabs/quire-adapter-vercel',
    nitroPreset: 'vercel',
    staticOutDir,
    vitePlugins: () => [
      ...nitro({
        ...options?.nitro,
        ...(options?.outputDir !== undefined
          ? {
              output: {
                ...options.nitro?.output,
                dir: options.outputDir,
                publicDir: staticOutDir,
              },
            }
          : {}),
        preset: 'vercel',
      }),
    ],
    afterBuild: async ({ rootDir, config }) => {
      if (!config.server.markdownNegotiation) {
        return;
      }
      await ensureMarkdownNegotiationRoute(
        path.resolve(rootDir, outputDir, 'config.json'),
        config.site.base,
      );
    },
  };
}
