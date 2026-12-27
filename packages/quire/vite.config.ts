import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: ['src/index.ts', 'src/server.ts', 'src/theme.ts', 'src/core.ts', 'src/cli.ts'],
    format: ['esm'],
    dts: true,
    clean: true,
    fixedExtension: false,
    platform: 'node',
    deps: {
      neverBundle: [
        '@judexlabs/quire-core',
        '@judexlabs/quire-theme',
        /^vite(\/|$)/,
        /^@tanstack\/react-start(\/|$)/,
        /^@tanstack\/react-router(\/|$)/,
        /^@tailwindcss\/vite(\/|$)/,
        /^@vitejs\/plugin-react(\/|$)/,
        /^@mdx-js\/rollup(\/|$)/,
        /^react(\/|$)/,
        /^react-dom(\/|$)/,
      ],
    },
  },
});
