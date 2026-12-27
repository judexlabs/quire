import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createMdxOptions, resolveQuireConfig } from '@judexlabs/quire-core';
import mdx from '@mdx-js/rollup';
import tailwindcss from '@tailwindcss/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { defineConfig, mergeConfig, type AliasOptions, type PluginOption } from 'vite';
import { createQuireVitePlugin } from './vite-plugin.ts';

const MANAGED_PACKAGES = [
  '@judexlabs/quire',
  '@judexlabs/quire-core',
  '@judexlabs/quire-theme',
  '@tanstack/react-router',
  '@tanstack/react-start',
  'react',
  'react-dom',
] as const;

function isManagedSpecifier(id: string): boolean {
  return MANAGED_PACKAGES.some((pkg) => id === pkg || id.startsWith(`${pkg}/`));
}

/**
 * Fallback resolver plugin allowing `.quire/` routes to resolve Quire's managed
 * framework packages under strict non-hoisted package managers (e.g. pnpm).
 */
export function createQuireDepResolverPlugin(): PluginOption {
  return {
    name: 'quire:dep-resolver',
    async resolveId(id: string, importer: string | undefined, options) {
      if (
        !isManagedSpecifier(id) ||
        id.startsWith('.') ||
        id.startsWith('/') ||
        id.startsWith('\0') ||
        id.startsWith('virtual:') ||
        id.startsWith('node:')
      ) {
        return null;
      }
      const existing = await this.resolve(id, importer, { ...options, skipSelf: true });
      if (existing !== null) {
        return existing;
      }
      try {
        const resolvedUrl = import.meta.resolve(id);
        if (resolvedUrl.startsWith('file://')) {
          return fileURLToPath(resolvedUrl);
        }
      } catch {
        return null;
      }
      return null;
    },
  };
}

function resolveTailwindAliases(): AliasOptions {
  try {
    const requireFromQuire = createRequire(import.meta.url);
    const entryCssPath = requireFromQuire.resolve('tailwindcss/index.css');
    return [{ find: /^tailwindcss$/, replacement: entryCssPath }];
  } catch {
    return [];
  }
}

/**
 * Returns Quire's bundled Vite plugins and core helpers so generated `.quire/vite.config.mjs`
 * works under strict non-hoisted package managers without requiring consumers to re-install them.
 */
export function createQuireViteRuntime() {
  return {
    createQuireVitePlugin,
    createQuireDepResolverPlugin,
    createMdxOptions,
    resolveQuireConfig,
    mdx,
    tailwindcss,
    tanstackStart,
    viteReact,
    defineConfig,
    mergeConfig,
    resolveAliases: resolveTailwindAliases(),
  };
}
