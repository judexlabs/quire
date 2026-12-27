import type { ResolvedQuireConfig } from '@judexlabs/quire-core';
import type { PluginOption } from 'vite';
import {
  buildVirtualModuleCode,
  resolveVirtualModuleId,
  type VirtualModuleState,
} from './virtual-modules.ts';

/**
 * Creates the Vite plugin serving `virtual:quire/{config,docs-manifest,theme,mdx-components,data}`.
 */
export function createQuireVitePlugin(
  config: ResolvedQuireConfig,
  runtime: VirtualModuleState,
): PluginOption {
  return {
    name: 'quire:virtual-modules',
    enforce: 'pre',
    resolveId(id: string) {
      return resolveVirtualModuleId(id);
    },
    load(id: string) {
      return buildVirtualModuleCode(id, config, runtime);
    },
  };
}
