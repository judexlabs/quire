import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { buildPagefindIndex, defineConfig, resolveQuireConfig, runQuireCheck } from './index.ts';

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('runQuireCheck (source)', () => {
  it('catches missing zh-cn translation, broken links/anchors (ignoring fenced code), orphan docs, and static/server violations', async () => {
    const root = await makeTempDir('quire-check-src-');
    await mkdir(path.join(root, 'docs', 'en'), { recursive: true });
    await mkdir(path.join(root, 'docs', 'zh-cn'), { recursive: true });
    await mkdir(path.join(root, 'src', 'api'), { recursive: true });

    await writeFile(
      path.join(root, 'docs', 'en', 'index.mdx'),
      [
        '---',
        'title: Intro',
        'description: Intro page.',
        '---',
        '',
        '## Setup',
        '',
        'Broken page [missing](/docs/missing).',
        'Broken local [anchor](#missing-anchor).',
        'Broken cross [anchor](/docs/guide#no-such-heading).',
        'Valid link [guide](/docs/guide#install).',
        '',
        '```md',
        'Ignored [broken](/docs/ignored-in-fence) and [anchor](#ignored-anchor).',
        '```',
        '',
      ].join('\n'),
      'utf8',
    );

    await writeFile(
      path.join(root, 'docs', 'en', 'guide.mdx'),
      [
        '---',
        'title: Guide',
        'description: Guide page.',
        '---',
        '',
        '## Install',
        '',
        'Install instructions.',
        '',
      ].join('\n'),
      'utf8',
    );

    await writeFile(
      path.join(root, 'docs', 'en', 'orphan.mdx'),
      ['---', 'title: Orphan', 'description: Not in sidebar.', '---', '', 'Orphan body.'].join(
        '\n',
      ),
      'utf8',
    );

    await writeFile(
      path.join(root, 'docs', 'zh-cn', 'index.mdx'),
      ['---', 'title: 简介', 'description: 简介页。', '---', '', '## 设置', '', '内容。'].join(
        '\n',
      ),
      'utf8',
    );

    await writeFile(path.join(root, 'src', 'api', 'ping.ts'), 'export default {};\n', 'utf8');

    const config = await resolveQuireConfig(
      defineConfig({
        site: { title: 'Check Site' },
        output: 'static',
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
          sidebar: [
            {
              title: 'Docs',
              items: [
                { title: 'Intro', slug: 'index' },
                { title: 'Guide', slug: 'guide' },
              ],
            },
          ],
        },
        server: {
          mcp: true,
        },
      }),
      root,
    );

    const result = await runQuireCheck(config, { mode: 'source' });
    expect(result.ok).toBe(false);
    expect(result.phase).toBe('source');

    const codes = new Set(result.diagnostics.map((d) => d.code));
    expect(codes.has('QUIRE-I18N-001')).toBe(true);
    expect(codes.has('QUIRE-LINK-001')).toBe(true);
    expect(codes.has('QUIRE-SIDEBAR-001')).toBe(true);
    expect(codes.has('QUIRE-CFG-001')).toBe(true);

    const linkMessages = result.diagnostics
      .filter((d) => d.code === 'QUIRE-LINK-001')
      .map((d) => d.message);
    expect(linkMessages.some((m) => m.includes('/docs/missing'))).toBe(true);
    expect(linkMessages.some((m) => m.includes('#missing-anchor'))).toBe(true);
    expect(linkMessages.some((m) => m.includes('#no-such-heading'))).toBe(true);
    expect(linkMessages.some((m) => m.includes('/docs/ignored-in-fence'))).toBe(false);
    expect(linkMessages.some((m) => m.includes('#ignored-anchor'))).toBe(false);

    const cfgMessages = result.diagnostics
      .filter((d) => d.code === 'QUIRE-CFG-001')
      .map((d) => d.message);
    expect(cfgMessages.some((m) => m.includes('ping.ts'))).toBe(true);
    expect(cfgMessages.some((m) => m.includes('mcp'))).toBe(true);
  });

  it('invokes plugin checks hooks in matching phase', async () => {
    const root = await makeTempDir('quire-check-plugin-');
    await mkdir(path.join(root, 'docs'), { recursive: true });
    await writeFile(
      path.join(root, 'docs', 'index.md'),
      ['---', 'title: Home', 'description: Home page.', '---', '', 'Hello.'].join('\n'),
      'utf8',
    );

    const seenPhases: string[] = [];
    const config = await resolveQuireConfig(
      defineConfig({
        site: { title: 'Hook Site' },
        plugins: [
          {
            name: 'custom-check',
            checks: [
              (ctx) => {
                seenPhases.push(ctx.phase);
                return [
                  {
                    code: 'CUSTOM-001',
                    severity: 'warning',
                    message: `hook ran in ${ctx.phase}`,
                  },
                ];
              },
            ],
          },
        ],
      }),
      root,
    );

    const result = await runQuireCheck(config, { mode: 'source' });
    expect(seenPhases).toEqual(['source']);
    expect(result.ok).toBe(true);
    expect(result.warningCount).toBe(1);
    expect(result.diagnostics.some((d) => d.code === 'CUSTOM-001')).toBe(true);
  });

  it('accepts per-locale llms links, href-based multi-locale sidebar items, and snake_case heading anchors', async () => {
    const root = await makeTempDir('quire-check-regressions-');
    await mkdir(path.join(root, 'docs', 'en'), { recursive: true });
    await mkdir(path.join(root, 'docs', 'zh-cn'), { recursive: true });

    await writeFile(
      path.join(root, 'docs', 'en', 'guide.mdx'),
      [
        '---',
        'title: Guide',
        'description: Regression check doc.',
        '---',
        '',
        '## foo_bar_baz',
        '',
        'Jump to [snake anchor](#foo_bar_baz) and [zh llms](/zh-cn/llms.txt) and [zh full](/zh-cn/llms-full.txt).',
        '',
        '## _italic_ and __bold__',
        '',
        'Link to [italic](#italic-and-bold).',
        '',
      ].join('\n'),
      'utf8',
    );

    await writeFile(
      path.join(root, 'docs', 'zh-cn', 'guide.mdx'),
      [
        '---',
        'title: 指南',
        'description: 回归测试文档。',
        '---',
        '',
        '## foo_bar_baz',
        '',
        '跳转到[锚点](#foo_bar_baz)。',
        '',
      ].join('\n'),
      'utf8',
    );

    const config = await resolveQuireConfig(
      defineConfig({
        site: { title: 'Regression Site' },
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
          sidebar: [
            {
              title: 'Docs',
              items: [{ title: 'Guide', href: '/docs/guide' }],
            },
          ],
        },
        ai: {
          perLocaleLlms: true,
        },
      }),
      root,
    );

    const result = await runQuireCheck(config, { mode: 'source' });
    expect(result.diagnostics).toEqual([]);
    expect(result.ok).toBe(true);
  });
});

describe('runQuireCheck (built)', () => {
  it('catches AI JSX/ESM leaks, machine/localhost leaks, and missing/nested 404 artifacts', async () => {
    const root = await makeTempDir('quire-check-built-');
    const distDir = path.join(root, 'dist', 'client');
    await mkdir(path.join(distDir, 'docs'), { recursive: true });
    await mkdir(path.join(distDir, '404'), { recursive: true });

    const sampleHomePath = ['/', 'Users', '/someone/'].join('');
    await writeFile(
      path.join(distDir, 'index.html'),
      [
        '<!doctype html><html><head><title>Home</title></head><body>',
        '<h1 id="top">Home</h1>',
        `<p>Path leak ${sampleHomePath}project and <a href="http://localhost:4321/api">dev</a></p>`,
        '<a href="/docs/missing">Missing</a>',
        '<a href="#no-anchor">Bad Anchor</a>',
        '<pre><code>http://localhost:3000/ok-in-code</code></pre>',
        '</body></html>',
      ].join('\n'),
      'utf8',
    );
    await writeFile(
      path.join(distDir, '404', 'index.html'),
      '<!doctype html><html><body>404</body></html>',
      'utf8',
    );
    await writeFile(path.join(distDir, 'llms.txt'), '# Site\n', 'utf8');
    await writeFile(
      path.join(distDir, 'llms-full.txt'),
      [
        '# Site',
        '',
        '<CustomTag prop="bad" />',
        '',
        '```mdx',
        '<AllowedInFence />',
        'import { Ignored } from "pkg";',
        '```',
        '',
      ].join('\n'),
      'utf8',
    );
    await writeFile(
      path.join(distDir, 'docs', 'guide.html'),
      '<!doctype html><html><body><a href="./other">Other</a></body></html>',
      'utf8',
    );
    await writeFile(
      path.join(distDir, 'docs', 'other.html'),
      '<!doctype html><html><body><h1 id="ok">Other</h1></body></html>',
      'utf8',
    );
    await writeFile(
      path.join(distDir, 'docs', 'guide.md'),
      ['# Guide', '', 'import {', '  Leaked,', '} from "./leaked";', ''].join('\n'),
      'utf8',
    );
    await writeFile(
      path.join(distDir, 'sitemap.xml'),
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>',
      'utf8',
    );
    await writeFile(path.join(distDir, 'robots.txt'), 'User-agent: *\nAllow: /\n', 'utf8');

    const config = await resolveQuireConfig(
      defineConfig({
        site: { title: 'Built Check' },
        search: { provider: 'none' },
      }),
      root,
    );

    const result = await runQuireCheck(config, { mode: 'built', distDir });
    expect(result.ok).toBe(false);

    const aiMessages = result.diagnostics
      .filter((d) => d.code === 'QUIRE-AI-001')
      .map((d) => d.message);
    expect(aiMessages.some((m) => m.includes('CustomTag'))).toBe(true);
    expect(aiMessages.some((m) => m.includes('import'))).toBe(true);
    expect(aiMessages.some((m) => m.includes('AllowedInFence'))).toBe(false);
    expect(aiMessages.some((m) => m.includes('Ignored'))).toBe(false);

    const hygieneMessages = result.diagnostics
      .filter((d) => d.code === 'QUIRE-HYGIENE-001')
      .map((d) => d.message);
    expect(hygieneMessages.some((m) => m.includes(sampleHomePath))).toBe(true);
    expect(hygieneMessages.some((m) => m.includes('http://localhost:4321'))).toBe(true);
    expect(hygieneMessages.some((m) => m.includes('http://localhost:3000'))).toBe(false);

    const buildMessages = result.diagnostics
      .filter((d) => d.code === 'QUIRE-BUILD-001')
      .map((d) => d.message);
    expect(buildMessages.some((m) => m.includes('404.html'))).toBe(true);
    expect(buildMessages.some((m) => m.includes('404/index.html'))).toBe(true);

    const linkMessages = result.diagnostics
      .filter((d) => d.code === 'QUIRE-LINK-001')
      .map((d) => d.message);
    expect(linkMessages.some((m) => m.includes('/docs/missing'))).toBe(true);
    expect(linkMessages.some((m) => m.includes('#no-anchor'))).toBe(true);
    expect(linkMessages.some((m) => m.includes('./other'))).toBe(false);
  });

  it('passes cleanly on a valid built static site', async () => {
    const root = await makeTempDir('quire-check-clean-');
    const distDir = path.join(root, 'dist', 'client');
    await mkdir(path.join(root, 'docs'), { recursive: true });
    await mkdir(path.join(distDir, 'docs'), { recursive: true });

    await writeFile(
      path.join(root, 'docs', 'index.md'),
      ['---', 'title: Home', 'description: Home doc.', '---', '', '## Intro', '', 'Clean.'].join(
        '\n',
      ),
      'utf8',
    );
    await writeFile(
      path.join(distDir, 'index.html'),
      '<!doctype html><html lang="en"><head><title>Home</title></head><body><main data-pagefind-body><h1 id="intro">Home</h1><a href="/index.md">MD</a><a href="#intro">Top</a></main></body></html>',
      'utf8',
    );
    await writeFile(
      path.join(distDir, '404.html'),
      '<!doctype html><html><body>Not found</body></html>',
      'utf8',
    );
    await writeFile(path.join(distDir, 'llms.txt'), '# Clean Site\n', 'utf8');
    await writeFile(path.join(distDir, 'llms-full.txt'), '# Clean Site\n\nClean.\n', 'utf8');
    await writeFile(path.join(distDir, 'index.md'), '# Home\n\nClean.\n', 'utf8');
    await writeFile(
      path.join(distDir, 'sitemap.xml'),
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>',
      'utf8',
    );
    await writeFile(path.join(distDir, 'robots.txt'), 'User-agent: *\nAllow: /\n', 'utf8');

    await buildPagefindIndex(distDir);

    const config = await resolveQuireConfig(
      defineConfig({
        site: { title: 'Clean Site', url: 'https://example.com' },
      }),
      root,
    );

    const result = await runQuireCheck(config, { mode: 'all', distDir });
    expect(result.diagnostics).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('flags localhost in mcp-index.json, expanded AI leak patterns, and missing Markdown mirrors', async () => {
    const root = await makeTempDir('quire-check-ai-gaps-');
    const distDir = path.join(root, 'dist', 'client');
    await mkdir(path.join(root, 'docs'), { recursive: true });
    await mkdir(distDir, { recursive: true });

    await writeFile(
      path.join(root, 'docs', 'guide.md'),
      ['---', 'title: Guide', 'description: Missing mirror.', '---', '', 'Hello.'].join('\n'),
      'utf8',
    );
    await writeFile(
      path.join(distDir, 'index.html'),
      '<!doctype html><html><body><h1>Home</h1></body></html>',
      'utf8',
    );
    await writeFile(
      path.join(distDir, '404.html'),
      '<!doctype html><html><body>Not found</body></html>',
      'utf8',
    );
    await writeFile(path.join(distDir, 'llms.txt'), '# Site\n', 'utf8');
    await writeFile(
      path.join(distDir, 'llms-full.txt'),
      [
        '# Site',
        '',
        'export abstract class HiddenBase {}',
        'export declare const token: string;',
        'Array:[<LeakedInArray />]',
        'Pair,<LeakedAfterComma />',
        'Quote"<LeakedAfterQuote />',
        'Semi;<LeakedAfterSemi />',
        '',
      ].join('\n'),
      'utf8',
    );
    await writeFile(
      path.join(distDir, 'mcp-index.json'),
      JSON.stringify({
        version: 1,
        siteTitle: 'Site',
        siteDescription: '',
        siteUrl: 'http://localhost:4321',
        defaultLocale: 'en',
        locales: ['en'],
        docs: [
          {
            locale: 'en',
            slug: 'guide',
            title: 'Guide',
            description: '',
            url: 'http://127.0.0.1:8787/guide',
            markdownPath: '/guide.md',
            markdown: 'Visit http://localhost:3000/secret\n\n```txt\nhttp://localhost:9999/ok\n```',
            headings: [],
          },
        ],
      }),
      'utf8',
    );
    await writeFile(
      path.join(distDir, 'sitemap.xml'),
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>',
      'utf8',
    );
    await writeFile(path.join(distDir, 'robots.txt'), 'User-agent: *\nAllow: /\n', 'utf8');

    const config = await resolveQuireConfig(
      defineConfig({
        site: { title: 'AI Gap Site' },
        search: { provider: 'none' },
      }),
      root,
    );

    const result = await runQuireCheck(config, { mode: 'built', distDir });
    expect(result.ok).toBe(false);

    const aiMessages = result.diagnostics
      .filter((d) => d.code === 'QUIRE-AI-001')
      .map((d) => d.message);
    expect(aiMessages.some((m) => m.includes('guide.md'))).toBe(true);
    expect(aiMessages.some((m) => m.includes('LeakedInArray'))).toBe(true);
    expect(aiMessages.some((m) => m.includes('LeakedAfterComma'))).toBe(true);
    expect(aiMessages.some((m) => m.includes('LeakedAfterQuote'))).toBe(true);
    expect(aiMessages.some((m) => m.includes('LeakedAfterSemi'))).toBe(true);
    expect(aiMessages.filter((m) => m.includes('ESM export')).length).toBeGreaterThanOrEqual(2);

    const hygieneMessages = result.diagnostics
      .filter((d) => d.code === 'QUIRE-HYGIENE-001')
      .map((d) => d.message);
    expect(hygieneMessages.some((m) => m.includes('http://localhost:4321'))).toBe(true);
    expect(hygieneMessages.some((m) => m.includes('http://127.0.0.1:8787'))).toBe(true);
    expect(hygieneMessages.some((m) => m.includes('http://localhost:3000'))).toBe(true);
    expect(hygieneMessages.some((m) => m.includes('http://localhost:9999'))).toBe(false);
  });
});
