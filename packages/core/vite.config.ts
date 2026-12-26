import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: ['src/index.ts'],
    format: ['esm'],
    dts: true,
    clean: true,
    fixedExtension: false,
    platform: 'node',
    deps: {
      neverBundle: [
        'zod',
        'yaml',
        'unified',
        'remark-parse',
        'remark-mdx',
        'remark-gfm',
        'remark-frontmatter',
        'remark-mdx-frontmatter',
        'remark-stringify',
        'rehype-slug',
        'rehype-autolink-headings',
        '@mdx-js/rollup',
        /^shiki(\/|$)/,
        /^@shikijs\/rehype(\/|$)/,
      ],
    },
  },
});
