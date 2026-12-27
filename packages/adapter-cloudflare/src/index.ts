import { cloudflare } from '@cloudflare/vite-plugin';
import type { QuireAdapter } from '@judexlabs/quire-core';
import { createWranglerCheckHook } from './wrangler-check.ts';

export interface CloudflareAdapterOptions {
  readonly configPath?: string;
  readonly persistState?: boolean | { readonly path: string };
  readonly viteEnvironmentName?: string;
}

/**
 * Creates the Cloudflare Workers adapter powered by `@cloudflare/vite-plugin`,
 * serving prerendered static assets via `env.ASSETS` fallback and validating
 * `wrangler.jsonc` (`QUIRE-CF-001`) during `quire check`.
 */
export function cloudflareAdapter(options?: CloudflareAdapterOptions): QuireAdapter {
  const viteEnvironmentName = options?.viteEnvironmentName ?? 'ssr';
  return {
    name: '@judexlabs/quire/adapters/cloudflare',
    workerEntry: '@judexlabs/quire/adapters/cloudflare/worker-entry',
    vitePlugins: () => [
      cloudflare({
        viteEnvironment: { name: viteEnvironmentName },
        ...(options?.configPath !== undefined ? { configPath: options.configPath } : {}),
        ...(options?.persistState !== undefined ? { persistState: options.persistState } : {}),
      }),
    ],
    checks: [createWranglerCheckHook(options?.configPath)],
  };
}

export { validateWranglerConfig } from './wrangler-check.ts';
