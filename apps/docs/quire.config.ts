import { readFileSync } from 'node:fs';
import { defineConfig } from '@judexlabs/quire';
import { cloudflareAdapter } from '@judexlabs/quire-adapter-cloudflare';
import { judexPreset } from '@judexlabs/quire-preset-judex';
import type { QuireDocsData, QuirePackageVersions } from './src/mdx/data-types.ts';
import { markdownRenderers } from './src/mdx/markdown.ts';

function readPackageVersion(relPath: string): string {
  const raw: unknown = JSON.parse(readFileSync(new URL(relPath, import.meta.url), 'utf8'));
  if (typeof raw === 'object' && raw !== null && 'version' in raw) {
    const { version } = raw;
    if (typeof version === 'string' && version.trim().length > 0) {
      return version.trim();
    }
  }
  return '0.0.0';
}

function loadQuireDocsData(): Readonly<Record<string, unknown>> {
  const versions: QuirePackageVersions = {
    quire: readPackageVersion('../../packages/quire/package.json'),
    core: readPackageVersion('../../packages/core/package.json'),
    theme: readPackageVersion('../../packages/theme/package.json'),
    'preset-judex': readPackageVersion('../../packages/preset-judex/package.json'),
    'adapter-cloudflare': readPackageVersion('../../packages/adapter-cloudflare/package.json'),
    'adapter-node': readPackageVersion('../../packages/adapter-node/package.json'),
    'adapter-vercel': readPackageVersion('../../packages/adapter-vercel/package.json'),
    'adapter-netlify': readPackageVersion('../../packages/adapter-netlify/package.json'),
  };

  const data: QuireDocsData = {
    quireVersion: versions.quire,
    versions,
    adapters: [
      {
        id: 'cloudflare',
        pkg: '@judexlabs/quire-adapter-cloudflare',
        version: versions['adapter-cloudflare'],
        runtimeEn: 'Cloudflare Workers (@cloudflare/vite-plugin)',
        runtimeZh: 'Cloudflare Workers（@cloudflare/vite-plugin）',
        staticOutDir: 'dist/client',
        liveNegotiationEn: 'Built-in via assets.run_worker_first',
        liveNegotiationZh: '内置支持（assets.run_worker_first）',
      },
      {
        id: 'node',
        pkg: '@judexlabs/quire-adapter-node',
        version: versions['adapter-node'],
        runtimeEn: 'Node.js 24+ (nitro node-server)',
        runtimeZh: 'Node.js 24+（nitro node-server）',
        staticOutDir: '.output/public',
        liveNegotiationEn: 'Built-in in Node HTTP server',
        liveNegotiationZh: '内置于 Node HTTP 服务',
      },
      {
        id: 'vercel',
        pkg: '@judexlabs/quire-adapter-vercel',
        version: versions['adapter-vercel'],
        runtimeEn: 'Vercel Build Output API v3 (nitro vercel)',
        runtimeZh: 'Vercel Build Output API v3（nitro vercel）',
        staticOutDir: '.vercel/output/static',
        liveNegotiationEn: 'Header route inserted ahead of filesystem',
        liveNegotiationZh: '在 filesystem 前注入请求头路由',
      },
      {
        id: 'netlify',
        pkg: '@judexlabs/quire-adapter-netlify',
        version: versions['adapter-netlify'],
        runtimeEn: 'Netlify Functions (nitro netlify)',
        runtimeZh: 'Netlify Functions（nitro netlify）',
        staticOutDir: 'dist',
        liveNegotiationEn: 'Requires custom Edge Function for prerendered routes',
        liveNegotiationZh: '预渲染路由需自定义 Edge Function',
      },
    ],
  };

  return { ...data };
}

export default defineConfig({
  site: {
    title: 'Quire',
    description:
      'Minimal AI-native documentation engine on TanStack Start, React 19, and Rubric neutral OKLCH tokens.',
    url: 'https://quire.judexlabs.com',
    trailingSlash: 'never',
    head: [
      { tag: 'link', attrs: { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' } },
      {
        tag: 'link',
        attrs: { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
      },
      {
        tag: 'meta',
        attrs: { property: 'og:image', content: 'https://quire.judexlabs.com/og-image.png' },
      },
      { tag: 'meta', attrs: { property: 'og:type', content: 'website' } },
      { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
    ],
  },
  output: 'server',
  adapter: cloudflareAdapter(),
  i18n: {
    defaultLocale: 'en',
    locales: {
      en: {
        label: 'English',
        lang: 'en',
        description:
          'Minimal AI-native documentation engine built on TanStack Start, React 19, Vite 8, and Rubric.',
      },
      'zh-cn': {
        label: '简体中文',
        lang: 'zh-CN',
        description: '基于 TanStack Start、React 19、Vite 8 与 Rubric 的极简 AI 原生文档引擎。',
      },
    },
  },
  docs: {
    dir: 'docs',
    basePath: '/docs',
    sidebar: 'auto',
  },
  mdx: {
    markdownRenderers,
  },
  theme: {
    nav: [
      { label: 'Docs', href: '/docs' },
      { label: 'GitHub', href: 'https://github.com/judexlabs/quire', external: true },
    ],
    defaultColorMode: 'system',
  },
  ai: {
    llmsTxt: true,
    llmsFullTxt: true,
    markdownMirrors: true,
    perLocaleLlms: true,
    summary:
      'Quire is a minimal, progressive (L0/L1/L2) AI-native documentation engine built on TanStack Start, React 19, and Rubric neutral OKLCH tokens.',
    portalLinks: [
      {
        title: 'GitHub Repository',
        url: 'https://github.com/judexlabs/quire',
        description: 'Source code (MIT) and documentation (CC BY 4.0).',
      },
      {
        title: 'Judex Labs Portal',
        url: 'https://judexlabs.com',
        description: 'Engineering governance tools for AI coding agents.',
      },
    ],
  },
  search: {
    provider: 'pagefind',
  },
  seo: {
    sitemap: true,
    robots: true,
  },
  server: {
    markdownNegotiation: true,
    mcp: true,
    securityHeaders: true,
  },
  data: loadQuireDocsData,
  plugins: [
    judexPreset({
      product: 'quire',
      repoUrl: 'https://github.com/judexlabs/quire',
    }),
  ],
});
