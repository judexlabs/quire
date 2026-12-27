import { fileURLToPath } from 'node:url';
import type { QuireAdapter } from '@judexlabs/quire-core';
import { nitro, type NitroPluginConfig } from 'nitro/vite';

export interface NetlifyAdapterOptions {
  readonly outputDir?: string;
  readonly nitro?: Omit<NitroPluginConfig, 'preset'>;
}

const NETLIFY_ENTRY_PATH = fileURLToPath(new URL('../runtime/netlify-entry.mjs', import.meta.url));

const DEFAULT_NETLIFY_HEADERS = [
  {
    for: '/*',
    values: {
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
  },
];

/**
 * Creates the Netlify adapter powered by Nitro (`preset: 'netlify'`), emitting
 * `.netlify/v1/{functions/**,config.json}` and writing static AI/SEO/Pagefind
 * artifacts directly into the Netlify publish directory (`dist`).
 *
 * WARNING: Netlify's emitted function config sets `preferStatic: true` and
 * `.netlify/v1/config.json` redirects cannot match arbitrary `Accept` request
 * headers ahead of static files. Live-CDN `Accept: text/markdown` negotiation
 * on prerendered routes therefore requires a custom Netlify Edge Function (or
 * disabling prerendering for negotiated routes).
 */
export function netlifyAdapter(options?: NetlifyAdapterOptions): QuireAdapter {
  const staticOutDir = options?.outputDir ?? 'dist';
  return {
    name: '@judexlabs/quire/adapters/netlify',
    nitroPreset: 'netlify',
    staticOutDir,
    vitePlugins: () => [
      ...nitro({
        entry: NETLIFY_ENTRY_PATH,
        ...options?.nitro,
        ...(options?.outputDir !== undefined
          ? {
              output: {
                ...options.nitro?.output,
                publicDir: staticOutDir,
              },
            }
          : {}),
        netlify: {
          ...options?.nitro?.netlify,
          config: {
            headers: DEFAULT_NETLIFY_HEADERS,
            ...options?.nitro?.netlify?.config,
          },
        },
        preset: 'netlify',
      }),
    ],
  };
}
