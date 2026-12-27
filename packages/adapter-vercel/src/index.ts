import path from 'node:path';
import type { QuireAdapter } from '@judexlabs/quire/core';
import { nitro, type NitroPluginConfig } from 'nitro/vite';

export interface VercelAdapterOptions {
  readonly outputDir?: string;
  readonly nitro?: Omit<NitroPluginConfig, 'preset'>;
}

/**
 * Creates the Vercel Build Output API v3 adapter powered by Nitro (`preset: 'vercel'`),
 * writing static AI/SEO/Pagefind artifacts directly into `.vercel/output/static`.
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
  };
}
