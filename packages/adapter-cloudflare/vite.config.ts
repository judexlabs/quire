import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: ['src/index.ts', 'src/worker-entry.ts'],
    format: ['esm'],
    dts: true,
    clean: true,
    fixedExtension: false,
    platform: 'node',
    deps: {
      neverBundle: [
        '@judexlabs/quire',
        '@judexlabs/quire/core',
        /^@cloudflare\/vite-plugin(\/|$)/,
        /^wrangler(\/|$)/,
      ],
    },
  },
});
