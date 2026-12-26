import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
  buildAiOutputs,
  buildPagefindIndex,
  buildRobotsTxt,
  buildSitemapXml,
  defineConfig,
  resolveQuireConfig,
  resolveSidebar,
  scanDocs,
} from './index.ts';

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('buildAiOutputs', () => {
  it('generates llms.txt, llms-full.txt, markdown mirrors, and mcp-index.json with zero JSX/ESM leaks', async () => {
    const root = await makeTempDir('quire-ai-');
    await mkdir(path.join(root, 'docs', 'en'), { recursive: true });
    await mkdir(path.join(root, 'docs', 'zh-cn'), { recursive: true });

    await writeFile(
      path.join(root, 'docs', 'en', 'index.mdx'),
      [
        '---',
        'title: Introduction',
        'description: Overview of the docs.',
        'order: 1',
        '---',
        '',
        'import { Aside } from "@example/ui";',
        '',
        '<Aside type="note" title="Heads up">',
        'Welcome to **Example** v{data.version}.',
        '</Aside>',
        '',
        '## Getting Started',
        '',
        'Read the [guide](/docs/guide).',
        '',
      ].join('\n'),
      'utf8',
    );

    await writeFile(
      path.join(root, 'docs', 'en', 'guide.mdx'),
      [
        '---',
        'title: Guide',
        'description: Step-by-step usage guide.',
        'order: 2',
        '---',
        '',
        'export const ignored = true;',
        '',
        '## Install',
        '',
        '```bash',
        '# Not a heading',
        'npm install example-cli',
        '```',
        '',
      ].join('\n'),
      'utf8',
    );

    await writeFile(
      path.join(root, 'docs', 'zh-cn', 'index.mdx'),
      [
        '---',
        'title: 简介',
        'description: 文档概览。',
        'order: 1',
        '---',
        '',
        '## 开始使用',
        '',
        '阅读[指南](/zh-cn/docs/guide)。',
        '',
      ].join('\n'),
      'utf8',
    );

    await writeFile(
      path.join(root, 'docs', 'zh-cn', 'guide.mdx'),
      [
        '---',
        'title: 指南',
        'description: 分步使用指南。',
        'order: 2',
        '---',
        '',
        '## 安装',
        '',
        '运行安装命令。',
        '',
      ].join('\n'),
      'utf8',
    );

    const config = await resolveQuireConfig(
      defineConfig({
        site: {
          title: 'Example Docs',
          description: 'Concise documentation site.',
          url: 'https://docs.example.com',
        },
        i18n: {
          defaultLocale: 'en',
          locales: {
            en: { label: 'English' },
            'zh-cn': { label: '简体中文', lang: 'zh-CN' },
          },
        },
        docs: {
          dir: 'docs',
          basePath: '/docs',
        },
        ai: {
          perLocaleLlms: true,
          portalLinks: [
            { title: 'Homepage', url: 'https://example.com', description: 'Main portal.' },
          ],
        },
      }),
      root,
    );

    const scanned = await scanDocs(config);
    expect(scanned.diagnostics).toEqual([]);
    const sidebar = resolveSidebar(scanned.docs, config);
    const result = buildAiOutputs(scanned.docs, sidebar, config, { version: '1.2.3' });

    expect(result.diagnostics).toEqual([]);
    expect(result.files.has('/llms.txt')).toBe(true);
    expect(result.files.has('/llms-full.txt')).toBe(true);
    expect(result.files.has('/docs/index.md')).toBe(true);
    expect(result.files.has('/docs/guide.md')).toBe(true);
    expect(result.files.has('/zh-cn/docs/index.md')).toBe(true);
    expect(result.files.has('/zh-cn/docs/guide.md')).toBe(true);
    expect(result.files.has('/zh-cn/llms.txt')).toBe(true);
    expect(result.files.has('/zh-cn/llms-full.txt')).toBe(true);
    expect(result.files.has('/mcp-index.json')).toBe(true);

    const llmsTxt = result.files.get('/llms.txt') ?? '';
    expect(llmsTxt).toContain('# Example Docs');
    expect(llmsTxt).toContain('> Concise documentation site.');
    expect(llmsTxt).toContain('https://docs.example.com/docs/index.md');
    expect(llmsTxt).toContain('https://docs.example.com/docs/guide.md');
    expect(llmsTxt).toContain('https://example.com');
    expect(llmsTxt).toContain('/zh-cn/llms.txt');

    const llmsFull = result.files.get('/llms-full.txt') ?? '';
    expect(llmsFull).not.toContain('import { Aside }');
    expect(llmsFull).not.toContain('export const ignored');
    expect(llmsFull).not.toContain('<Aside');
    expect(llmsFull).toContain('Welcome to **Example** v1.2.3.');
    expect(llmsFull).toContain('npm install example-cli');

    const guideMd = result.files.get('/docs/guide.md') ?? '';
    expect(guideMd).not.toContain('export const ignored');
    expect(guideMd).toContain('# Guide');

    const zhLlms = result.files.get('/zh-cn/llms.txt') ?? '';
    expect(zhLlms).toContain('https://docs.example.com/zh-cn/docs/index.md');
    expect(zhLlms).toContain('简介');

    const zhFull = result.files.get('/zh-cn/llms-full.txt') ?? '';
    expect(zhFull).toContain('阅读[指南](/zh-cn/docs/guide)');

    expect(result.mcpIndex.version).toBe(1);
    expect(result.mcpIndex.docs).toHaveLength(4);
    const guideEntry = result.mcpIndex.docs.find(
      (doc) => doc.locale === 'en' && doc.slug === 'guide',
    );
    expect(guideEntry?.markdownPath).toBe('/docs/guide.md');
    expect(guideEntry?.url).toBe('https://docs.example.com/docs/guide');
    expect(guideEntry?.headings).toEqual([
      { id: 'guide', text: 'Guide', depth: 1 },
      { id: 'install', text: 'Install', depth: 2 },
    ]);

    const parsedJson = JSON.parse(result.files.get('/mcp-index.json') ?? '{}') as {
      docs?: unknown[];
    };
    expect(parsedJson.docs).toHaveLength(4);
  });

  it('uses doc.markdownPath directly for leaf slugs named docs and skips per-locale files by default', async () => {
    const root = await makeTempDir('quire-ai-leaf-');
    await mkdir(path.join(root, 'docs'), { recursive: true });
    await writeFile(
      path.join(root, 'docs', 'docs.md'),
      ['---', 'title: Docs Page', 'description: Leaf doc named docs.', '---', '', 'Body.'].join(
        '\n',
      ),
      'utf8',
    );

    const config = await resolveQuireConfig(
      defineConfig({
        site: { title: 'Single Locale' },
        docs: { dir: 'docs', basePath: '/docs' },
      }),
      root,
    );

    const scanned = await scanDocs(config);
    const sidebar = resolveSidebar(scanned.docs, config);
    const result = buildAiOutputs(scanned.docs, sidebar, config, {});

    expect(result.files.has('/docs/docs.md')).toBe(true);
    expect(result.files.has('/docs/docs/index.md')).toBe(false);
    expect(result.files.has('/zh-cn/llms.txt')).toBe(false);
  });

  it('falls back to doc routePath and omits Markdown lines when markdownMirrors is false', async () => {
    const root = await makeTempDir('quire-ai-no-mirrors-');
    await mkdir(path.join(root, 'docs'), { recursive: true });
    await writeFile(
      path.join(root, 'docs', 'guide.md'),
      ['---', 'title: Guide', 'description: Guide without mirror.', '---', '', 'Body text.'].join(
        '\n',
      ),
      'utf8',
    );
    await writeFile(
      path.join(root, 'docs', 'extra.md'),
      ['---', 'title: Extra', 'description: Unlisted page.', '---', '', 'Extra body.'].join('\n'),
      'utf8',
    );

    const config = await resolveQuireConfig(
      defineConfig({
        site: { title: 'No Mirrors', url: 'https://docs.example.com' },
        docs: {
          dir: 'docs',
          basePath: '/docs',
          sidebar: [{ title: 'Docs', items: [{ title: 'Guide', slug: 'guide' }] }],
        },
        ai: { markdownMirrors: false },
      }),
      root,
    );

    const scanned = await scanDocs(config);
    const sidebar = resolveSidebar(scanned.docs, config);
    const result = buildAiOutputs(scanned.docs, sidebar, config, {});

    expect(result.files.has('/docs/guide.md')).toBe(false);
    expect(result.files.has('/docs/extra.md')).toBe(false);

    const llmsTxt = result.files.get('/llms.txt') ?? '';
    expect(llmsTxt).toContain('https://docs.example.com/docs/guide');
    expect(llmsTxt).toContain('https://docs.example.com/docs/extra');
    expect(llmsTxt).not.toContain('.md)');

    const llmsFull = result.files.get('/llms-full.txt') ?? '';
    expect(llmsFull).toContain('Source: https://docs.example.com/docs/guide');
    expect(llmsFull).not.toContain('Markdown:');
  });
});

describe('buildSitemapXml & buildRobotsTxt', () => {
  it('emits slashless canonical URLs with complete hreflang (en, zh-cn, x-default)', async () => {
    const root = await makeTempDir('quire-sitemap-');
    const config = await resolveQuireConfig(
      defineConfig({
        site: {
          title: 'SEO Site',
          url: 'https://docs.example.com/',
          trailingSlash: 'never',
        },
        i18n: {
          defaultLocale: 'en',
          locales: {
            en: { label: 'English', lang: 'en' },
            'zh-cn': { label: '简体中文', lang: 'zh-cn' },
          },
        },
      }),
      root,
    );

    const xml = buildSitemapXml(
      [
        { path: '/', locale: 'en' },
        { path: '/docs/', locale: 'en' },
        { path: '/zh-cn/', locale: 'zh-cn' },
        { path: '/zh-cn/docs/', locale: 'zh-cn' },
        { path: '/hidden', locale: 'en', noindex: true },
        { path: '/404.html' },
      ],
      config,
    );

    expect(xml).toContain('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    expect(xml).toContain('<loc>https://docs.example.com/</loc>');
    expect(xml).toContain('<loc>https://docs.example.com/docs</loc>');
    expect(xml).toContain('<loc>https://docs.example.com/zh-cn</loc>');
    expect(xml).toContain('<loc>https://docs.example.com/zh-cn/docs</loc>');
    expect(xml).not.toContain('/docs/</loc>');
    expect(xml).not.toContain('/zh-cn/</loc>');
    expect(xml).not.toContain('/hidden');
    expect(xml).not.toContain('404.html');
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="en" href="https://docs.example.com/docs" />',
    );
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="zh-cn" href="https://docs.example.com/zh-cn/docs" />',
    );
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="x-default" href="https://docs.example.com/docs" />',
    );

    const robots = buildRobotsTxt(config);
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain('Sitemap: https://docs.example.com/sitemap.xml');
  });

  it('pairs hreflang alternates accurately on subpath sites (site.base !== "/")', async () => {
    const root = await makeTempDir('quire-sitemap-subpath-');
    const config = await resolveQuireConfig(
      defineConfig({
        site: {
          title: 'Subpath SEO',
          url: 'https://docs.example.com',
          base: '/sub/',
          trailingSlash: 'never',
        },
        i18n: {
          defaultLocale: 'en',
          locales: {
            en: { label: 'English', lang: 'en' },
            'zh-cn': { label: '简体中文', lang: 'zh-cn' },
          },
        },
      }),
      root,
    );

    const xml = buildSitemapXml([{ path: '/sub/docs' }, { path: '/sub/zh-cn/docs' }], config);

    expect(xml).toContain('<loc>https://docs.example.com/sub/docs</loc>');
    expect(xml).toContain('<loc>https://docs.example.com/sub/zh-cn/docs</loc>');
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="en" href="https://docs.example.com/sub/docs" />',
    );
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="zh-cn" href="https://docs.example.com/sub/zh-cn/docs" />',
    );
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="x-default" href="https://docs.example.com/sub/docs" />',
    );
  });
});

describe('buildPagefindIndex', () => {
  it('indexes static HTML and prunes unused Pagefind UI assets', async () => {
    const staticDir = await makeTempDir('quire-pagefind-');
    await mkdir(path.join(staticDir, 'docs'), { recursive: true });
    await writeFile(
      path.join(staticDir, 'index.html'),
      '<!doctype html><html lang="en"><head><title>Home</title></head><body><main data-pagefind-body><h1>Welcome Home</h1><p>Static documentation search works offline.</p></main></body></html>',
      'utf8',
    );
    await writeFile(
      path.join(staticDir, 'docs', 'guide.html'),
      '<!doctype html><html lang="en"><head><title>Guide</title></head><body><main data-pagefind-body><h1>Install Guide</h1><p>Run the command to install.</p></main></body></html>',
      'utf8',
    );

    const result = await buildPagefindIndex(staticDir);
    expect(result.pageCount).toBe(2);
    expect(result.writtenFiles).toBeGreaterThan(0);

    const files = await readdir(path.join(staticDir, 'pagefind'));
    expect(files).toContain('pagefind.js');
    expect(
      files.some(
        (name) =>
          name.startsWith('pagefind-ui.') ||
          name.startsWith('pagefind-modular-ui.') ||
          name.startsWith('pagefind-component-ui.') ||
          name === 'pagefind-highlight.js',
      ),
    ).toBe(false);
  });
});
