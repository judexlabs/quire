import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: ['src/index.ts', 'src/static-fallback.ts'],
    format: ['esm'],
    dts: true,
    clean: true,
    fixedExtension: false,
    platform: 'node',
    deps: {
      neverBundle: ['@judexlabs/quire', '@judexlabs/quire/core', /^nitro(\/|$)/],
    },
  },
});
