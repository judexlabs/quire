import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: ['src/index.ts'],
    format: ['esm'],
    dts: true,
    clean: true,
    fixedExtension: false,
    platform: 'browser',
    deps: {
      neverBundle: [
        /^react(\/|$)/,
        /^react-dom(\/|$)/,
        /^@base-ui\/react(\/|$)/,
        /^motion(\/|$)/,
        /^lucide-react(\/|$)/,
        'class-variance-authority',
        'clsx',
        'tailwind-merge',
        '@judexlabs/quire-core',
      ],
    },
  },
});
