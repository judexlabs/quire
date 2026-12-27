import { defineConfig } from '@judexlabs/quire';
import { markdownRenderers } from './src/mdx/markdown.ts';

export default defineConfig({
  site: {
    title: 'Quire L1 Demo',
    description: 'Bilingual app-shell documentation fixture with custom pages, slots, and MDX.',
    url: 'https://demo.example.com',
  },
  i18n: {
    defaultLocale: 'en',
    locales: {
      en: {
        label: 'English',
        lang: 'en',
        description: 'English documentation for the L1 app-shell example.',
      },
      'zh-cn': {
        label: '简体中文',
        lang: 'zh-CN',
        description: 'L1 应用外壳示例的简体中文文档。',
      },
    },
  },
  docs: {
    basePath: '/docs',
  },
  mdx: {
    markdownRenderers,
  },
  theme: {
    nav: [
      { label: 'Home', href: '/' },
      { label: 'Docs', href: '/docs' },
    ],
    footer: {
      copyright: 'MIT Licensed Demo',
    },
    slotOptions: {
      brandTag: 'L1',
      footerNote: 'Powered by build-time data',
    },
  },
  ai: {
    perLocaleLlms: true,
    summary: 'Bilingual app-shell documentation example.',
  },
  data: () => ({
    releaseChannel: 'canary',
    metricValue: '12ms',
  }),
});
