import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: {
      index: 'src/index.ts',
      'slots/index': 'src/slots/index.tsx',
    },
    format: ['esm'],
    dts: true,
    clean: true,
    fixedExtension: false,
    platform: 'neutral',
    deps: {
      neverBundle: [
        /^node:/,
        /^react(\/|$)/,
        /^react-dom(\/|$)/,
        /^lucide-react(\/|$)/,
        /^@judexlabs\/quire(\/|$)/,
      ],
    },
  },
});
