import path from 'node:path';
import type { QuireAdapter } from '@judexlabs/quire-core';
import { nitro, type NitroPluginConfig } from 'nitro/vite';

export interface NodeAdapterOptions {
  readonly outputDir?: string;
  readonly nitro?: Omit<NitroPluginConfig, 'preset'>;
}

/**
 * Creates the Node.js server adapter powered by Nitro (`preset: 'node-server'`),
 * outputting a runnable `.output/server/index.mjs` and writing static AI/SEO/Pagefind
 * artifacts directly into `.output/public`.
 */
export function nodeAdapter(options?: NodeAdapterOptions): QuireAdapter {
  const outputDir = options?.outputDir ?? '.output';
  const staticOutDir = path.posix.join(outputDir.split(path.sep).join('/'), 'public');
  return {
    name: '@judexlabs/quire/adapters/node',
    nitroPreset: 'node-server',
    workerEntry: '@judexlabs/quire/adapters/node/static-fallback',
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
        preset: 'node-server',
      }),
    ],
  };
}
