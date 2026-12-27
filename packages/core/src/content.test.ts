import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { resolveQuireConfig, resolveSidebar, scanDocs } from './index.ts';

const tempDirs: string[] = [];

async function createFixtureRoot(files: Readonly<Record<string, string>>): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'quire-content-'));
  tempDirs.push(dir);
  for (const [relPath, content] of Object.entries(files)) {
    const absPath = path.join(dir, relPath);
    await mkdir(path.dirname(absPath), { recursive: true });
    await writeFile(absPath, content, 'utf8');
  }
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('scanDocs', () => {
  it('parses .md and .mdx docs, derives collision-free routes and markdown paths, and separates body from frontmatter', async () => {
    const rootDir = await createFixtureRoot({
      'docs/index.mdx': '---\ntitle: Home\ndescription: Docs home.\norder: 1\n---\n\n# Welcome\n',
      'docs/docs.md':
        '---\ntitle: Docs Leaf\ndescription: Leaf named docs.\norder: 2\n---\n\nLeaf body.\n',
      'docs/rules/index.md':
        '---\ntitle: Rules Index\ndescription: All rules.\n---\n\nRules intro.\n',
      'docs/rules/no-any.mdx':
        '---\ntitle: No Any\ndescription: Disallow any.\nsidebarLabel: no-any\norder: 5\ncategory: lint\n---\n\nRule details.\n',
    });

    const config = await resolveQuireConfig(
      {
        site: { title: 'Test Docs' },
        docs: { basePath: '/docs' },
      },
      rootDir,
    );

    const { docs, diagnostics } = await scanDocs(config);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(docs).toHaveLength(4);

    const byRoute = new Map(docs.map((doc) => [doc.routePath, doc]));

    const home = byRoute.get('/docs');
    expect(home?.markdownPath).toBe('/docs/index.md');
    expect(home?.slug).toBe('');
    expect(home?.body.trim()).toBe('# Welcome');

    const docsLeaf = byRoute.get('/docs/docs');
    expect(docsLeaf?.markdownPath).toBe('/docs/docs.md');
    expect(docsLeaf?.slug).toBe('docs');

    const rulesIndex = byRoute.get('/docs/rules');
    expect(rulesIndex?.markdownPath).toBe('/docs/rules/index.md');
    expect(rulesIndex?.slug).toBe('rules');

    const noAny = byRoute.get('/docs/rules/no-any');
    expect(noAny?.markdownPath).toBe('/docs/rules/no-any.md');
    expect(noAny?.sidebarLabel).toBe('no-any');
    expect(noAny?.order).toBe(5);
    expect(noAny?.frontmatter['category']).toBe('lint');
  });

  it('validates required title/description and optional custom Zod frontmatterSchema', async () => {
    const rootDir = await createFixtureRoot({
      'docs/missing-desc.md': '---\ntitle: Only Title\n---\n\nOops.\n',
      'docs/bad-custom.md':
        '---\ntitle: Bad Custom\ndescription: Missing ruleId.\nseverity: invalid\n---\n\nOops.\n',
      'docs/valid.md':
        '---\ntitle: Valid\ndescription: Valid rule doc.\nruleId: R-001\nseverity: error\n---\n\nOK.\n',
    });

    const config = await resolveQuireConfig(
      {
        site: { title: 'Schema Test' },
        docs: {
          frontmatterSchema: z.object({
            ruleId: z.string().min(1),
            severity: z.enum(['error', 'warning']),
          }),
        },
      },
      rootDir,
    );

    const { docs, diagnostics } = await scanDocs(config);
    expect(docs.map((doc) => doc.slug)).toEqual(['valid']);

    const errors = diagnostics.filter((item) => item.severity === 'error');
    expect(errors.length).toBeGreaterThanOrEqual(2);
    expect(errors.some((item) => item.file?.endsWith('missing-desc.md'))).toBe(true);
    expect(errors.some((item) => item.file?.endsWith('bad-custom.md'))).toBe(true);
  });

  it('scans multi-locale directories without duplicating sibling locale roots', async () => {
    const rootDir = await createFixtureRoot({
      'docs/index.md': '---\ntitle: English Home\ndescription: EN.\n---\n\nHello\n',
      'docs/zh-cn/index.md': '---\ntitle: 中文首页\ndescription: ZH.\n---\n\n你好\n',
      'docs/zh-cn/guide.md': '---\ntitle: 指南\ndescription: 指南。\n---\n\n内容\n',
    });

    const config = await resolveQuireConfig(
      {
        site: { title: 'Bilingual' },
        i18n: {
          defaultLocale: 'en',
          locales: {
            en: { label: 'English', dir: '.' },
            'zh-cn': { label: '简体中文', dir: 'zh-cn' },
          },
        },
        docs: { basePath: '/docs' },
      },
      rootDir,
    );

    const { docs, diagnostics } = await scanDocs(config);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(docs.map((doc) => `${doc.locale}:${doc.routePath}`)).toEqual([
      'en:/docs',
      'zh-cn:/zh-cn/docs',
      'zh-cn:/zh-cn/docs/guide',
    ]);
    expect(docs.find((doc) => doc.locale === 'zh-cn' && doc.slug === '')?.markdownPath).toBe(
      '/zh-cn/docs/index.md',
    );
  });

  it('reports duplicate route collisions', async () => {
    const rootDir = await createFixtureRoot({
      'docs/guide.md': '---\ntitle: Guide MD\ndescription: First.\n---\n\nOne\n',
      'docs/guide.mdx': '---\ntitle: Guide MDX\ndescription: Second.\n---\n\nTwo\n',
    });

    const config = await resolveQuireConfig({ site: { title: 'Dup' } }, rootDir);
    const { diagnostics } = await scanDocs(config);
    expect(
      diagnostics.some((item) => item.code === 'QUIRE-CNT-004' && item.severity === 'error'),
    ).toBe(true);
  });
});

describe('resolveSidebar', () => {
  it('sorts auto-sidebar by frontmatter order, filename fallback, and _meta.json group labels', async () => {
    const rootDir = await createFixtureRoot({
      'docs/index.md': '---\ntitle: Welcome\ndescription: Start.\norder: 1\n---\n',
      'docs/guides/_meta.json': JSON.stringify({
        title: 'User Guides',
        order: 1,
        collapsed: false,
      }),
      'docs/guides/zeta.md': '---\ntitle: Zeta\ndescription: Last.\norder: 20\n---\n',
      'docs/guides/alpha.md': '---\ntitle: Alpha\ndescription: Unordered A.\n---\n',
      'docs/guides/beta.md': '---\ntitle: Beta\ndescription: First ordered.\norder: 10\n---\n',
      'docs/reference/_meta.json': JSON.stringify({
        title: 'API Reference',
        order: 2,
        collapsed: true,
      }),
      'docs/reference/cli.md': '---\ntitle: CLI\ndescription: Commands.\n---\n',
    });

    const config = await resolveQuireConfig(
      {
        site: { title: 'Sidebar Site' },
        docs: { basePath: '/docs', sidebar: 'auto' },
      },
      rootDir,
    );

    const { docs } = await scanDocs(config);
    const groups = resolveSidebar(docs, config);

    expect(groups.map((group) => group.title)).toEqual([
      'Overview',
      'User Guides',
      'API Reference',
    ]);
    expect(groups[1]?.collapsed).toBe(false);
    expect(groups[1]?.items.map((item) => item.title)).toEqual(['Beta', 'Zeta', 'Alpha']);
    expect(groups[2]?.collapsed).toBe(true);
    expect(groups[2]?.items.map((item) => item.href)).toEqual(['/docs/reference/cli']);
  });

  it('resolves explicit sidebar groups against scanned docs', async () => {
    const rootDir = await createFixtureRoot({
      'docs/intro.md': '---\ntitle: Intro\ndescription: Intro.\n---\n',
      'docs/setup.md': '---\ntitle: Setup\ndescription: Setup.\n---\n',
    });

    const config = await resolveQuireConfig(
      {
        site: { title: 'Explicit Sidebar' },
        docs: {
          basePath: '/docs',
          sidebar: [
            {
              title: 'Start',
              items: [
                { title: 'Introduction', slug: 'intro' },
                { title: 'External', href: 'https://example.com' },
              ],
            },
          ],
        },
      },
      rootDir,
    );

    const { docs } = await scanDocs(config);
    const groups = resolveSidebar(docs, config);
    expect(groups).toEqual([
      {
        title: 'Start',
        items: [
          { title: 'Introduction', slug: 'intro', href: '/docs/intro' },
          { title: 'External', href: 'https://example.com' },
        ],
      },
    ]);
  });

  it('resolves explicit bilingual sidebar groups per locale', async () => {
    const rootDir = await createFixtureRoot({
      'docs/en/index.md': '---\ntitle: Home\ndescription: EN home.\n---\n',
      'docs/en/setup.md': '---\ntitle: Setup\ndescription: EN setup.\n---\n',
      'docs/zh-cn/index.md': '---\ntitle: 首页\ndescription: 中文首页。\n---\n',
      'docs/zh-cn/setup.md': '---\ntitle: 安装\ndescription: 中文安装。\n---\n',
    });

    const config = await resolveQuireConfig(
      {
        site: { title: 'Bilingual Sidebar' },
        i18n: {
          defaultLocale: 'en',
          locales: {
            en: { label: 'English', lang: 'en' },
            'zh-cn': { label: '简体中文', lang: 'zh-CN' },
          },
        },
        docs: {
          basePath: '/docs',
          sidebar: [
            {
              title: { en: 'Getting Started', 'zh-cn': '快速入门' },
              items: [
                { title: { en: 'Overview', 'zh-cn': '概览' }, slug: 'index' },
                { title: { en: 'Setup', 'zh-cn': '安装' }, slug: 'setup' },
              ],
            },
          ],
        },
      },
      rootDir,
    );

    const { docs } = await scanDocs(config);
    expect(resolveSidebar(docs, config, { locale: 'en' })).toEqual([
      {
        title: 'Getting Started',
        items: [
          { title: 'Overview', slug: 'index', href: '/docs' },
          { title: 'Setup', slug: 'setup', href: '/docs/setup' },
        ],
      },
    ]);
    expect(resolveSidebar(docs, config, { locale: 'zh-cn' })).toEqual([
      {
        title: '快速入门',
        items: [
          { title: '概览', slug: 'index', href: '/zh-cn/docs' },
          { title: '安装', slug: 'setup', href: '/zh-cn/docs/setup' },
        ],
      },
    ]);
  });
});
