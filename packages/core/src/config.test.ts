import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
  QuireConfigError,
  defineConfig,
  resolveQuireConfig,
  type QuireAdapter,
  type QuirePlugin,
} from './index.ts';

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map(async (dir) => {
      await rm(dir, { recursive: true, force: true });
    }),
  );
});

describe('defineConfig', () => {
  it('returns the config object unchanged', () => {
    const raw = { site: { title: 'Quire Demo' } };
    expect(defineConfig(raw)).toBe(raw);
  });
});

describe('resolveQuireConfig', () => {
  it('applies L0 auto-defaults and infers site.title from directory basename', async () => {
    const dir = await makeTempDir('quire-l0-dir-');
    const resolved = await resolveQuireConfig(undefined, dir);

    expect(resolved.site.title).toBe(path.basename(dir));
    expect(resolved.site.base).toBe('/');
    expect(resolved.site.trailingSlash).toBe('never');
    expect(resolved.output).toBe('static');
    expect(resolved.docs.dir).toBe('docs');
    expect(resolved.docs.basePath).toBe('/');
    expect(resolved.docs.sidebar).toBe('auto');
    expect(resolved.pages.dir).toBe('src/pages');
    expect(resolved.search.provider).toBe('pagefind');
    expect(resolved.ai.llmsTxt).toBe(true);
    expect(resolved.ai.llmsFullTxt).toBe(true);
    expect(resolved.ai.markdownMirrors).toBe(true);
    expect(resolved.ai.perLocaleLlms).toBe(false);
    expect(resolved.seo.sitemap).toBe(true);
    expect(resolved.seo.robots).toBe(true);
    expect(resolved.server.apiDir).toBe('src/api');
    expect(resolved.server.markdownNegotiation).toBe(false);
    expect(resolved.server.mcp).toEqual({ enabled: false, path: '/mcp' });
    expect(resolved.server.securityHeaders).toBe(true);
  });

  it('infers site.title from package.json name when present', async () => {
    const dir = await makeTempDir('quire-l0-pkg-');
    await writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'acme-docs' }), 'utf8');

    const resolved = await resolveQuireConfig(undefined, dir);
    expect(resolved.site.title).toBe('acme-docs');
  });

  it('defaults docs.basePath to /docs when hasCustomHome is true', async () => {
    const dir = await makeTempDir('quire-home-');
    const resolved = await resolveQuireConfig(undefined, dir, {
      hasCustomHome: true,
    });

    expect(resolved.docs.basePath).toBe('/docs');
  });

  it('lets explicit docs.basePath override the hasCustomHome default', async () => {
    const dir = await makeTempDir('quire-explicit-basepath-');
    const resolved = await resolveQuireConfig(
      { site: { title: 'Guide' }, docs: { basePath: '/guide/' } },
      dir,
      { hasCustomHome: true },
    );

    expect(resolved.docs.basePath).toBe('/guide');
  });

  it('normalizes site.base with leading and trailing slashes', async () => {
    const dir = await makeTempDir('quire-subpath-');
    const resolved = await resolveQuireConfig(
      { site: { title: 'Subpath', base: 'quire-demo' } },
      dir,
    );

    expect(resolved.site.base).toBe('/quire-demo/');
  });

  it('throws QUIRE-CFG-002 when output is server without an adapter', async () => {
    const dir = await makeTempDir('quire-no-adapter-');

    await expect(
      resolveQuireConfig({ site: { title: 'X' }, output: 'server' }, dir),
    ).rejects.toMatchObject({
      name: 'QuireConfigError',
      code: 'QUIRE-CFG-002',
    });

    const caught = await resolveQuireConfig({ site: { title: 'X' }, output: 'server' }, dir).catch(
      (error: unknown) => error,
    );
    expect(caught).toBeInstanceOf(QuireConfigError);
    expect((caught as QuireConfigError).diagnostic).toMatchObject({
      severity: 'error',
      code: 'QUIRE-CFG-002',
    });
  });

  it('accepts output server when an adapter is provided and normalizes mcp object', async () => {
    const dir = await makeTempDir('quire-server-');
    const adapter: QuireAdapter = { name: 'test-adapter' };
    const resolved = await resolveQuireConfig(
      {
        site: { title: 'Server Docs' },
        output: 'server',
        adapter,
        server: { mcp: { path: '/custom-mcp' }, markdownNegotiation: true },
      },
      dir,
    );

    expect(resolved.output).toBe('server');
    expect(resolved.adapter?.name).toBe('test-adapter');
    expect(resolved.server.mcp).toEqual({ enabled: true, path: '/custom-mcp' });
    expect(resolved.server.markdownNegotiation).toBe(true);
  });

  it('throws QUIRE-CFG-004 when i18n.defaultLocale is not declared in locales', async () => {
    const dir = await makeTempDir('quire-bad-locale-');

    await expect(
      resolveQuireConfig(
        {
          site: { title: 'Bad i18n' },
          i18n: {
            defaultLocale: 'fr',
            locales: { en: { label: 'English' } },
          },
        },
        dir,
      ),
    ).rejects.toMatchObject({ code: 'QUIRE-CFG-004' });
  });

  it('merges plugin config hooks in order with user config winning and accumulates arrays/maps', async () => {
    const dir = await makeTempDir('quire-plugins-');
    const pluginARenderer = (): string => 'from-a';
    const pluginBRenderer = (): string => 'from-b';
    const userRenderer = (): string => 'from-user';

    const remarkA = 'remark-a';
    const remarkB = 'remark-b';
    const remarkUser = 'remark-user';
    const rehypeA = 'rehype-a';
    const rehypeB = 'rehype-b';

    const pluginA: QuirePlugin = {
      name: 'plugin-a',
      config: {
        site: {
          description: 'Desc from A',
          head: [{ tag: 'meta', attrs: { name: 'plugin-a', content: '1' } }],
        },
        ai: { summary: 'Summary A', llmsTxt: false },
        theme: { defaultColorMode: 'dark', slotOptions: { a: 1, shared: 'a' } },
      },
      tailwindSources: ['./plugins/a/src'],
      markdownRenderers: { Shared: pluginARenderer, OnlyA: pluginARenderer },
      remarkPlugins: [remarkA],
      rehypePlugins: [rehypeA],
      data: { fromA: true, shared: 'a' },
      themeSlots: 'plugin-a/slots',
    };

    const pluginB: QuirePlugin = {
      name: 'plugin-b',
      config: (current) => ({
        site: {
          description: `${current.site?.description ?? ''} + B`,
          head: [{ tag: 'meta', attrs: { name: 'plugin-b', content: '2' } }],
        },
        theme: { slotOptions: { b: 2, shared: 'b' } },
      }),
      tailwindSources: ['./plugins/b/src', './plugins/a/src'],
      markdownRenderers: { Shared: pluginBRenderer, OnlyB: pluginBRenderer },
      remarkPlugins: [remarkB],
      rehypePlugins: [rehypeB],
      data: async () => ({ fromB: true, shared: 'b' }),
      themeSlots: 'plugin-b/slots',
    };

    const resolved = await resolveQuireConfig(
      {
        site: {
          title: 'User Site',
          head: [{ tag: 'meta', attrs: { name: 'user', content: '3' } }],
        },
        ai: { llmsTxt: true },
        theme: { defaultColorMode: 'light', slotOptions: { shared: 'user' } },
        mdx: {
          remarkPlugins: [remarkUser],
          markdownRenderers: { Shared: userRenderer },
        },
        data: { shared: 'user', fromUser: true },
        plugins: [pluginA, pluginB],
      },
      dir,
    );

    expect(resolved.site.title).toBe('User Site');
    expect(resolved.site.description).toBe('Desc from A + B');
    expect(resolved.site.head.map((tag) => tag.attrs?.name)).toEqual([
      'plugin-a',
      'plugin-b',
      'user',
    ]);
    expect(resolved.ai.llmsTxt).toBe(true);
    expect(resolved.ai.summary).toBe('Summary A');
    expect(resolved.theme.defaultColorMode).toBe('light');
    expect(resolved.theme.slotOptions).toEqual({ a: 1, b: 2, shared: 'user' });
    expect(resolved.theme.slotModules).toEqual(['plugin-a/slots', 'plugin-b/slots']);
    expect(resolved.tailwindSources).toEqual(['./plugins/a/src', './plugins/b/src']);
    expect(resolved.mdx.remarkPlugins).toEqual([remarkA, remarkB, remarkUser]);
    expect(resolved.mdx.rehypePlugins).toEqual([rehypeA, rehypeB]);
    expect(
      resolved.mdx.markdownRenderers.Shared?.({}, '', {
        data: {},
        locale: 'en',
        slug: 'index',
        frontmatter: {},
      }),
    ).toBe('from-user');
    expect(
      resolved.mdx.markdownRenderers.OnlyA?.({}, '', {
        data: {},
        locale: 'en',
        slug: 'index',
        frontmatter: {},
      }),
    ).toBe('from-a');
    expect(
      resolved.mdx.markdownRenderers.OnlyB?.({}, '', {
        data: {},
        locale: 'en',
        slug: 'index',
        frontmatter: {},
      }),
    ).toBe('from-b');
    expect(resolved.data).toEqual({
      fromA: true,
      fromB: true,
      fromUser: true,
      shared: 'user',
    });
  });

  it('preserves strict plugin array order across top-level fields and config patches in both directions', async () => {
    const dir = await makeTempDir('quire-plugin-order-');
    const rendererA = (): string => 'from-a';
    const rendererB = (): string => 'from-b';
    const ctx = { data: {}, locale: 'en', slug: 'index', frontmatter: {} };

    const topLevelA: QuirePlugin = {
      name: 'top-a',
      remarkPlugins: ['remark-a'],
      rehypePlugins: ['rehype-a'],
      markdownRenderers: { Shared: rendererA },
      themeSlots: 'a/slots',
      mdxComponents: 'a/mdx',
    };
    const configPatchB: QuirePlugin = {
      name: 'cfg-b',
      config: {
        mdx: {
          remarkPlugins: ['remark-b'],
          rehypePlugins: ['rehype-b'],
          markdownRenderers: { Shared: rendererB },
          components: 'b/mdx',
        },
        theme: { slots: 'b/slots' },
      },
    };

    const forward = await resolveQuireConfig(
      { site: { title: 'Forward' }, plugins: [topLevelA, configPatchB] },
      dir,
    );
    expect(forward.mdx.remarkPlugins).toEqual(['remark-a', 'remark-b']);
    expect(forward.mdx.rehypePlugins).toEqual(['rehype-a', 'rehype-b']);
    expect(forward.mdx.markdownRenderers.Shared?.({}, '', ctx)).toBe('from-b');
    expect(forward.theme.slotModules).toEqual(['a/slots', 'b/slots']);
    expect(forward.theme.slots).toBe('b/slots');
    expect(forward.mdx.componentModules).toEqual(['a/mdx', 'b/mdx']);
    expect(forward.mdx.components).toBeUndefined();

    const configPatchA: QuirePlugin = {
      name: 'cfg-a',
      config: {
        mdx: {
          remarkPlugins: ['remark-a'],
          rehypePlugins: ['rehype-a'],
          markdownRenderers: { Shared: rendererA },
          components: 'a/mdx',
        },
        theme: { slots: 'a/slots' },
      },
    };
    const topLevelB: QuirePlugin = {
      name: 'top-b',
      remarkPlugins: ['remark-b'],
      rehypePlugins: ['rehype-b'],
      markdownRenderers: { Shared: rendererB },
      themeSlots: 'b/slots',
      mdxComponents: 'b/mdx',
    };

    const reverse = await resolveQuireConfig(
      { site: { title: 'Reverse' }, plugins: [configPatchA, topLevelB] },
      dir,
    );
    expect(reverse.mdx.remarkPlugins).toEqual(['remark-a', 'remark-b']);
    expect(reverse.mdx.rehypePlugins).toEqual(['rehype-a', 'rehype-b']);
    expect(reverse.mdx.markdownRenderers.Shared?.({}, '', ctx)).toBe('from-b');
    expect(reverse.theme.slotModules).toEqual(['a/slots', 'b/slots']);
    expect(reverse.theme.slots).toBe('b/slots');
    expect(reverse.mdx.componentModules).toEqual(['a/mdx', 'b/mdx']);
    expect(reverse.mdx.components).toBeUndefined();

    const withUser = await resolveQuireConfig(
      {
        site: { title: 'With User MDX' },
        mdx: { components: 'user/mdx' },
        plugins: [configPatchA, topLevelB],
      },
      dir,
    );
    expect(withUser.mdx.componentModules).toEqual(['a/mdx', 'b/mdx', 'user/mdx']);
    expect(withUser.mdx.components).toBe('user/mdx');
  });

  it('rejects invalid site.trailingSlash with QUIRE-CFG-003', async () => {
    const dir = await makeTempDir('quire-invalid-schema-');

    await expect(
      resolveQuireConfig(
        {
          site: {
            title: 'Invalid',
            trailingSlash: 'sometimes' as 'never',
          },
        },
        dir,
      ),
    ).rejects.toMatchObject({ code: 'QUIRE-CFG-003' });
  });

  it('resolves localized nav, sidebar, editLink, theme.fonts, i18n messages, and additive seo.jsonLd', async () => {
    const dir = await makeTempDir('quire-i18n-seo-');
    const orgJsonLd = { '@context': 'https://schema.org', '@type': 'Organization', name: 'Acme' };
    const appJsonLd = {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Acme Docs',
    };

    const resolved = await resolveQuireConfig(
      {
        site: { title: 'Acme', url: 'https://docs.example.com' },
        i18n: {
          defaultLocale: 'en',
          locales: {
            en: { label: 'English', lang: 'en', messages: { docsLabel: 'Guides' } },
            'zh-cn': { label: '简体中文', lang: 'zh-CN', messages: { docsLabel: '指南' } },
          },
        },
        docs: {
          editLink: {
            pattern: 'https://github.com/acme/docs/blob/main/:path',
            label: { en: 'Edit page', 'zh-cn': '编辑此页' },
          },
          sidebar: [
            {
              title: { en: 'Start', 'zh-cn': '开始' },
              items: [{ title: { en: 'Intro', 'zh-cn': '简介' }, slug: 'intro' }],
            },
          ],
        },
        theme: {
          fonts: false,
          nav: [{ label: { en: 'Docs', 'zh-cn': '文档' }, href: '/docs' }],
          footer: {
            copyright: { en: '© Acme', 'zh-cn': '© Acme 中文' },
          },
        },
        seo: {
          ogImage: '/og.png',
          ogImageAlt: { en: 'Acme cover', 'zh-cn': 'Acme 封面' },
          ogSiteName: { en: 'Acme Docs', 'zh-cn': 'Acme 文档' },
          twitterCard: 'summary_large_image',
          jsonLd: [appJsonLd],
        },
        plugins: [
          {
            name: 'seo-plugin',
            config: {
              seo: {
                jsonLd: [orgJsonLd],
              },
            },
          },
        ],
      },
      dir,
    );

    expect(resolved.theme.fonts).toBe(false);
    expect(resolved.docs.editLink).toEqual({
      pattern: 'https://github.com/acme/docs/blob/main/:path',
      label: { en: 'Edit page', 'zh-cn': '编辑此页' },
    });
    expect(resolved.i18n?.locales['zh-cn']?.messages).toEqual({ docsLabel: '指南' });
    expect(resolved.theme.nav).toEqual([{ label: { en: 'Docs', 'zh-cn': '文档' }, href: '/docs' }]);
    expect(resolved.seo.ogImage).toBe('/og.png');
    expect(resolved.seo.ogImageAlt).toEqual({ en: 'Acme cover', 'zh-cn': 'Acme 封面' });
    expect(resolved.seo.ogSiteName).toEqual({ en: 'Acme Docs', 'zh-cn': 'Acme 文档' });
    expect(resolved.seo.twitterCard).toBe('summary_large_image');
    expect(resolved.seo.jsonLd).toEqual([orgJsonLd, appJsonLd]);
  });

  it('rejects traversal and absolute paths in docs.dir, pages.dir, and server.apiDir', async () => {
    const dir = await makeTempDir('quire-dir-traversal-');
    const winAbs = ['C:', 'Windows'].join('\\');
    const badValues = ['../escape', 'nested/../../escape', '..\\escape', '/etc', winAbs];
    for (const bad of badValues) {
      await expect(
        resolveQuireConfig({ site: { title: 'Bad' }, docs: { dir: bad } }, dir),
      ).rejects.toMatchObject({ code: 'QUIRE-CFG-003' });
      await expect(
        resolveQuireConfig({ site: { title: 'Bad' }, pages: { dir: bad } }, dir),
      ).rejects.toMatchObject({ code: 'QUIRE-CFG-003' });
      await expect(
        resolveQuireConfig({ site: { title: 'Bad' }, server: { apiDir: bad } }, dir),
      ).rejects.toMatchObject({ code: 'QUIRE-CFG-003' });
    }
  });
});
