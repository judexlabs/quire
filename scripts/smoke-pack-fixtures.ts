import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function writeFixture(
  siteDir: string,
  relPath: string,
  content: string,
): Promise<void> {
  const fullPath = path.join(siteDir, relPath);
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, content, 'utf8');
}

export async function writeL0StaticSite(siteDir: string, quireTarballSpec: string): Promise<void> {
  await writeFixture(
    siteDir,
    'package.json',
    `${JSON.stringify(
      {
        name: 'quire-smoke-l0',
        private: true,
        type: 'module',
        scripts: {
          build: 'quire build',
          check: 'quire check',
        },
        dependencies: {
          '@judexlabs/quire': quireTarballSpec,
          react: '^19.3.1',
          'react-dom': '^19.3.1',
        },
      },
      null,
      2,
    )}\n`,
  );

  await writeFixture(
    siteDir,
    'pnpm-workspace.yaml',
    ['allowBuilds:', '  esbuild: true', ''].join('\n'),
  );

  await writeFixture(
    siteDir,
    'docs/index.mdx',
    [
      '---',
      'title: Static Overview',
      'description: Zero-config L0 smoke test.',
      '---',
      '',
      '<Badge text="L0" variant="note" />',
      '',
      '## Ready',
      '',
      '<Callout type="tip" title="Zero adapters">Builds without wrangler or nitro.</Callout>',
      '',
    ].join('\n'),
  );
}

export async function writeL2CloudflareSite(
  siteDir: string,
  quireTarballSpec: string,
  presetTarballSpec: string,
): Promise<void> {
  await writeFixture(
    siteDir,
    'package.json',
    `${JSON.stringify(
      {
        name: 'quire-smoke-l2',
        private: true,
        type: 'module',
        scripts: {
          build: 'quire build',
          check: 'quire check',
        },
        dependencies: {
          '@judexlabs/quire': quireTarballSpec,
          '@judexlabs/quire-preset-judex': presetTarballSpec,
          react: '^19.3.1',
          'react-dom': '^19.3.1',
        },
        devDependencies: {
          '@cloudflare/vite-plugin': '~1.72.4',
          wrangler: '^4.176.1',
        },
      },
      null,
      2,
    )}\n`,
  );

  await writeFixture(
    siteDir,
    'pnpm-workspace.yaml',
    ['allowBuilds:', '  esbuild: true', '  workerd: true', ''].join('\n'),
  );

  await writeFixture(
    siteDir,
    'quire.config.ts',
    [
      "import { defineConfig } from '@judexlabs/quire';",
      "import { cloudflareAdapter } from '@judexlabs/quire/adapters/cloudflare';",
      "import { judexPreset } from '@judexlabs/quire-preset-judex';",
      '',
      'export default defineConfig({',
      '  site: {',
      "    title: 'Smoke Docs',",
      "    description: 'Standalone tarball consumer verification.',",
      "    url: 'https://smoke.example.com',",
      '  },',
      "  output: 'server',",
      '  adapter: cloudflareAdapter(),',
      '  i18n: {',
      "    defaultLocale: 'en',",
      '    locales: {',
      "      en: { label: 'English', lang: 'en' },",
      "      'zh-cn': { label: '简体中文', lang: 'zh-CN' },",
      '    },',
      '  },',
      '  docs: {',
      "    dir: 'docs',",
      "    basePath: '/docs',",
      '    editLink: {',
      "      pattern: 'https://github.com/example/smoke/blob/main/:path',",
      '    },',
      '    sidebar: [',
      '      {',
      "        title: { en: 'Guides', 'zh-cn': '指南' },",
      "        items: [{ title: { en: 'Overview', 'zh-cn': '概览' }, slug: 'index' }],",
      '      },',
      '    ],',
      '  },',
      '  theme: {',
      "    nav: [{ label: { en: 'Docs', 'zh-cn': '文档' }, href: '/docs' }],",
      '  },',
      '  seo: {',
      "    ogImage: '/og-image.png',",
      "    ogImageAlt: { en: 'Smoke Docs', 'zh-cn': '冒烟测试文档' },",
      '    jsonLd: [',
      "      { '@context': 'https://schema.org', '@type': 'Organization', name: 'Smoke Org' },",
      '    ],',
      '  },',
      '  server: {',
      '    markdownNegotiation: true,',
      '    mcp: true,',
      '    securityHeaders: true,',
      "    redirects: [{ from: '/legacy', to: '/docs', status: 301 }],",
      '  },',
      '  plugins: [',
      "    judexPreset({ product: 'quire', repoUrl: 'https://github.com/judexlabs/quire' }),",
      '  ],',
      '});',
      '',
    ].join('\n'),
  );

  await writeFixture(
    siteDir,
    'wrangler.jsonc',
    `${JSON.stringify(
      {
        name: 'quire-smoke-worker',
        main: '.quire/server.ts',
        compatibility_date: '2026-12-27',
        compatibility_flags: ['nodejs_compat'],
        assets: {
          binding: 'ASSETS',
          not_found_handling: '404-page',
          html_handling: 'drop-trailing-slash',
          run_worker_first: [
            '/api/*',
            '/mcp',
            '/legacy',
            '/docs',
            '/docs/*',
            '/zh-cn/docs',
            '/zh-cn/docs/*',
          ],
        },
      },
      null,
      2,
    )}\n`,
  );

  await writeFixture(
    siteDir,
    'public/_headers',
    '/ecosystem.json\n  Access-Control-Allow-Origin: *\n',
  );

  await writeFixture(
    siteDir,
    'src/pages/index.tsx',
    [
      'export const pageMeta = {',
      "  title: { en: 'Smoke Home', 'zh-cn': '冒烟首页' },",
      "  description: { en: 'Home EN', 'zh-cn': '首页中文' },",
      "  jsonLd: [{ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Smoke' }],",
      '};',
      'export default function Home() {',
      '  return <main><h1>Smoke</h1></main>;',
      '}',
      '',
    ].join('\n'),
  );

  await writeFixture(
    siteDir,
    'docs/en/index.mdx',
    [
      '---',
      'title: Overview',
      'description: English overview.',
      '---',
      '',
      '<Badge text="MIT" variant="note" />',
      '',
      '## Section',
      '',
      '<Callout type="tip" title="Tip">Works standalone.</Callout>',
      '',
      '<Card title="Guide" icon="warning" description="Check details" href="/docs" />',
      '',
      '```svg',
      '<svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z" /></svg>',
      '```',
      '',
    ].join('\n'),
  );

  await writeFixture(
    siteDir,
    'docs/zh-cn/index.mdx',
    [
      '---',
      'title: 概览',
      'description: 中文概览。',
      '---',
      '',
      '<Badge text="MIT" variant="note" />',
      '',
      '## 章节',
      '',
      '<Callout type="tip" title="提示">独立包可用。</Callout>',
      '',
      '<Card title="指南" icon="warning" description="查看详情" href="/zh-cn/docs" />',
      '',
      '```svg',
      '<svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z" /></svg>',
      '```',
      '',
    ].join('\n'),
  );
}
