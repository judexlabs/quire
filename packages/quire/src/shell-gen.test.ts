import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { resolveQuireConfig, resolveSidebar, scanDocs } from '@judexlabs/quire-core';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { generateQuireShell } from './shell-gen.ts';
import { createQuireVitePlugin } from './vite-plugin.ts';

const tempDirs: string[] = [];

async function makeTempProject(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'quire-shell-gen-'));
  tempDirs.push(dir);
  return dir;
}

async function fileExists(target: string): Promise<boolean> {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function writeDoc(rootDir: string, relPath: string, title: string, description: string) {
  const fullPath = path.join(rootDir, relPath);
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(
    fullPath,
    `---\ntitle: ${title}\ndescription: ${description}\n---\n\n## Overview\n\nHello ${title}.\n`,
  );
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('generateQuireShell', () => {
  it('generates static L0 shell with docs at /, unified virtual manifest loading, and zero server-adapter imports', async () => {
    const rootDir = await makeTempProject();
    await writeDoc(rootDir, 'docs/index.mdx', 'Home', 'Docs home');
    await writeDoc(rootDir, 'docs/guide.mdx', 'Guide', 'Getting started');

    const config = await resolveQuireConfig({ site: { title: 'L0 Docs' } }, rootDir);
    const { docs } = await scanDocs(config);
    const sidebars = { en: resolveSidebar(docs, config, { locale: 'en' }) };

    const result = await generateQuireShell(config, { docs, sidebars });
    expect(result.quireDir).toBe(path.join(rootDir, '.quire'));
    expect(result.viteConfigPath).toBe(path.join(rootDir, '.quire', 'vite.config.mjs'));

    const viteConfig = await readFile(result.viteConfigPath, 'utf8');
    expect(viteConfig).toContain("srcDirectory: '.quire'");
    expect(viteConfig).toContain("routesDirectory: 'routes'");
    expect(viteConfig).toContain("generatedRouteTree: 'routeTree.gen.ts'");
    expect(viteConfig).toContain("base: '/'");
    expect(viteConfig).not.toMatch(/nitro|cloudflare|wrangler/i);

    expect(await fileExists(path.join(result.quireDir, 'server.ts'))).toBe(false);
    expect(await fileExists(path.join(result.quireDir, 'entry.css'))).toBe(true);
    expect(await fileExists(path.join(result.quireDir, 'router.tsx'))).toBe(true);
    expect(await fileExists(path.join(result.quireDir, 'routes', '__root.tsx'))).toBe(true);
    expect(await fileExists(path.join(result.quireDir, 'routes', '404.tsx'))).toBe(true);

    const indexRoute = await readFile(path.join(result.quireDir, 'routes', 'index.tsx'), 'utf8');
    const splatRoute = await readFile(path.join(result.quireDir, 'routes', '$.tsx'), 'utf8');
    expect(indexRoute).toContain('virtual:quire/docs-manifest');
    expect(splatRoute).toContain('virtual:quire/docs-manifest');
    expect(indexRoute).not.toMatch(/import\s+.*from\s+['"][^'"]*\.mdx['"]/);
    expect(splatRoute).not.toMatch(/import\s+.*from\s+['"][^'"]*\.mdx['"]/);
    expect(indexRoute).toContain('data-pagefind-filter');
    expect(splatRoute).toContain('data-pagefind-filter');

    const rootRoute = await readFile(path.join(result.quireDir, 'routes', '__root.tsx'), 'utf8');
    expect(rootRoute).toContain('createThemeInitScript');
    expect(rootRoute).toContain('defaultColorMode');

    expect(result.prerenderPages.map((p) => p.path)).toEqual(
      expect.arrayContaining(['/', '/guide', '/404']),
    );
    expect(result.prerenderPages.find((p) => p.path === '/404')?.prerender?.outputPath).toBe(
      '/404.html',
    );
  });

  it('generates L1 bilingual shell with custom home, subpath base, dynamic page, and convention auto-discovery', async () => {
    const rootDir = await makeTempProject();
    await writeDoc(rootDir, 'docs/en/index.mdx', 'Docs', 'English docs');
    await writeDoc(rootDir, 'docs/en/setup.mdx', 'Setup', 'Setup guide');
    await writeDoc(rootDir, 'docs/zh-cn/index.mdx', '文档', '中文文档');
    await writeDoc(rootDir, 'docs/zh-cn/setup.mdx', '安装', '安装指南');

    await mkdir(path.join(rootDir, 'src', 'pages', 'blog'), { recursive: true });
    await mkdir(path.join(rootDir, 'src', 'theme'), { recursive: true });
    await mkdir(path.join(rootDir, 'src', 'mdx'), { recursive: true });
    await writeFile(
      path.join(rootDir, 'src', 'pages', 'index.tsx'),
      'export default function Home() { return <main>Custom Home</main>; }\n',
    );
    await writeFile(
      path.join(rootDir, 'src', 'pages', 'blog', '[slug].tsx'),
      `export const pageMeta = { title: 'Post', locales: ['en'] };\nexport default function Post() { return <article>Post</article>; }\n`,
    );
    await writeFile(
      path.join(rootDir, 'src', 'theme', 'slots.tsx'),
      'export function HeaderBrand() { return <span>Brand</span>; }\n',
    );
    await writeFile(
      path.join(rootDir, 'src', 'mdx', 'components.tsx'),
      'export const mdxComponents = {};\n',
    );

    const config = await resolveQuireConfig(
      {
        site: { title: 'L1 Site', base: '/quire-demo/' },
        i18n: {
          defaultLocale: 'en',
          locales: {
            en: { label: 'English', lang: 'en' },
            'zh-cn': { label: '简体中文', lang: 'zh-CN' },
          },
        },
        theme: { defaultColorMode: 'dark' },
      },
      rootDir,
      { hasCustomHome: true },
    );
    const { docs } = await scanDocs(config);
    const sidebars = {
      en: resolveSidebar(docs, config, { locale: 'en' }),
      'zh-cn': resolveSidebar(docs, config, { locale: 'zh-cn' }),
    };

    const result = await generateQuireShell(config, {
      docs,
      sidebars,
      pages: [
        {
          filePath: path.join(rootDir, 'src', 'pages', 'index.tsx'),
          routePath: '/',
          meta: { title: 'Home' },
        },
        {
          filePath: path.join(rootDir, 'src', 'pages', 'blog', '[slug].tsx'),
          routePath: '/blog/$slug',
          isDynamic: true,
          meta: { title: 'Post', locales: ['en'] },
          staticParams: [{ slug: 'hello' }, { slug: 'world' }],
        },
      ],
    });

    const viteConfig = await readFile(result.viteConfigPath, 'utf8');
    expect(viteConfig).toContain("base: '/quire-demo/'");
    expect(viteConfig).toContain("basepath: '/quire-demo'");
    expect(viteConfig).not.toMatch(/nitro|cloudflare|wrangler/i);

    const routerCode = await readFile(path.join(result.quireDir, 'router.tsx'), 'utf8');
    expect(routerCode).toContain("basepath: '/quire-demo'");

    const rootRoute = await readFile(path.join(result.quireDir, 'routes', '__root.tsx'), 'utf8');
    expect(rootRoute).toContain("const SITE_BASE = '/quire-demo/';");
    expect(rootRoute).toContain('base={SITE_BASE}');
    expect(rootRoute).toContain("const DEFAULT_COLOR_MODE = 'dark';");
    expect(rootRoute).toContain('defaultColorMode={DEFAULT_COLOR_MODE}');

    const enHomeRoute = await readFile(path.join(result.quireDir, 'routes', 'index.tsx'), 'utf8');
    expect(enHomeRoute).toContain('src/pages/index.tsx');
    expect(await fileExists(path.join(result.quireDir, 'routes', 'zh-cn', 'index.tsx'))).toBe(true);
    expect(await fileExists(path.join(result.quireDir, 'routes', 'docs', 'index.tsx'))).toBe(true);
    expect(await fileExists(path.join(result.quireDir, 'routes', 'docs', '$.tsx'))).toBe(true);
    expect(
      await fileExists(path.join(result.quireDir, 'routes', 'zh-cn', 'docs', 'index.tsx')),
    ).toBe(true);
    expect(await fileExists(path.join(result.quireDir, 'routes', 'zh-cn', 'docs', '$.tsx'))).toBe(
      true,
    );
    expect(await fileExists(path.join(result.quireDir, 'routes', 'blog', '$slug.tsx'))).toBe(true);
    expect(
      await fileExists(path.join(result.quireDir, 'routes', 'zh-cn', 'blog', '$slug.tsx')),
    ).toBe(false);

    const runtimeState = JSON.parse(
      await readFile(path.join(result.quireDir, 'runtime-state.json'), 'utf8'),
    ) as {
      readonly runtime: {
        readonly themeSlotModules: readonly string[];
        readonly mdxComponentModules: readonly string[];
      };
    };
    expect(runtimeState.runtime.themeSlotModules).toContain(
      path.join(rootDir, 'src', 'theme', 'slots.tsx'),
    );
    expect(runtimeState.runtime.mdxComponentModules).toContain(
      path.join(rootDir, 'src', 'mdx', 'components.tsx'),
    );

    const prerenderPaths = result.prerenderPages.map((p) => p.path);
    expect(prerenderPaths).toEqual(
      expect.arrayContaining([
        '/',
        '/zh-cn',
        '/docs',
        '/docs/setup',
        '/zh-cn/docs',
        '/zh-cn/docs/setup',
        '/blog/hello',
        '/blog/world',
        '/404',
      ]),
    );
  });

  it('generates L2 server entry and API route wrappers when output is server', async () => {
    const rootDir = await makeTempProject();
    await writeDoc(rootDir, 'docs/index.mdx', 'Docs', 'Server docs');
    await mkdir(path.join(rootDir, 'src', 'api', 'items'), { recursive: true });
    await writeFile(
      path.join(rootDir, 'src', 'api', 'ping.ts'),
      'export function GET() { return new Response("pong"); }\n',
    );
    await writeFile(
      path.join(rootDir, 'src', 'api', 'items', '[id].ts'),
      'export function GET(_req, ctx) { return Response.json({ id: ctx.params.id }); }\n',
    );

    const config = await resolveQuireConfig(
      {
        site: { title: 'L2 Site' },
        output: 'server',
        adapter: { name: 'dummy-adapter' },
        server: { markdownNegotiation: true, mcp: true },
      },
      rootDir,
    );
    const { docs } = await scanDocs(config);
    const sidebars = { en: resolveSidebar(docs, config, { locale: 'en' }) };

    const result = await generateQuireShell(config, {
      docs,
      sidebars,
      configModulePath: path.join(rootDir, 'quire.config.ts'),
    });

    const serverEntry = await readFile(path.join(result.quireDir, 'server.ts'), 'utf8');
    expect(serverEntry).toContain('createQuireServerHandler');
    expect(serverEntry).toContain('/api/ping');
    expect(serverEntry).toContain('/api/items/$id');

    const pingWrapper = await readFile(
      path.join(result.quireDir, 'routes', 'api', 'ping.ts'),
      'utf8',
    );
    expect(pingWrapper).toContain("createFileRoute('/api/ping')");
    expect(pingWrapper).toContain('src/api/ping.ts');

    const itemWrapper = await readFile(
      path.join(result.quireDir, 'routes', 'api', 'items', '$id.ts'),
      'utf8',
    );
    expect(itemWrapper).toContain("createFileRoute('/api/items/$id')");

    const viteConfig = await readFile(result.viteConfigPath, 'utf8');
    expect(viteConfig).toContain("entry: './server.ts'");
    expect(viteConfig).toContain('quire.config.ts');
  });
});

describe('createQuireVitePlugin virtual modules', () => {
  it('resolves and loads all five virtual:quire/* modules with a single import.meta.glob in docs-manifest', async () => {
    const rootDir = await makeTempProject();
    await writeDoc(rootDir, 'docs/index.mdx', 'Docs', 'Intro');
    await writeDoc(rootDir, 'docs/guide.mdx', 'Guide', 'Guide page');

    const config = await resolveQuireConfig(
      {
        site: { title: 'Virtual Test', base: '/app/' },
        theme: { slotOptions: { badge: 'beta' } },
        data: { version: '1.2.3' },
      },
      rootDir,
    );
    const { docs } = await scanDocs(config);
    const sidebars = { en: resolveSidebar(docs, config, { locale: 'en' }) };

    const plugin = createQuireVitePlugin(config, {
      docs,
      sidebars,
      themeSlotModules: [path.join(rootDir, 'src', 'theme', 'slots.tsx')],
      mdxComponentModules: [path.join(rootDir, 'src', 'mdx', 'components.tsx')],
      data: config.data,
    });

    const singlePlugin = Array.isArray(plugin) ? plugin[0] : plugin;
    if (
      !singlePlugin ||
      typeof singlePlugin !== 'object' ||
      !('resolveId' in singlePlugin) ||
      !('load' in singlePlugin)
    ) {
      throw new Error('Expected a Vite plugin object with resolveId and load hooks.');
    }

    const resolveId = singlePlugin.resolveId as (id: string) => string | null;
    const load = singlePlugin.load as (id: string) => string | null;

    const configId = resolveId('virtual:quire/config');
    const manifestId = resolveId('virtual:quire/docs-manifest');
    const themeId = resolveId('virtual:quire/theme');
    const mdxId = resolveId('virtual:quire/mdx-components');
    const dataId = resolveId('virtual:quire/data');

    expect(configId).toBeTruthy();
    expect(manifestId).toBeTruthy();
    expect(themeId).toBeTruthy();
    expect(mdxId).toBeTruthy();
    expect(dataId).toBeTruthy();

    const configCode = load(configId ?? '');
    expect(configCode).toContain('"title":"Virtual Test"');
    expect(configCode).not.toContain('rootDir');

    const manifestCode = load(manifestId ?? '');
    expect(manifestCode?.match(/import\.meta\.glob\(/g)?.length).toBe(1);
    expect(manifestCode).toContain('"/docs/index.mdx"');
    expect(manifestCode).toContain('"/docs/guide.mdx"');
    expect(manifestCode).toContain('loadDocModule');

    const themeCode = load(themeId ?? '');
    expect(themeCode).toContain('src/theme/slots.tsx');

    const mdxCode = load(mdxId ?? '');
    expect(mdxCode).toContain('DEFAULT_MDX_COMPONENTS');
    expect(mdxCode).toContain('src/mdx/components.tsx');

    const dataCode = load(dataId ?? '');
    expect(dataCode).toContain('"version":"1.2.3"');
  });
});

describe('Fix Round 1 regressions', () => {
  it('emits directory index routes for nested index pages and API routes without parent-layout shadowing', async () => {
    const rootDir = await makeTempProject();
    await writeDoc(rootDir, 'docs/index.mdx', 'Docs', 'Home');

    await mkdir(path.join(rootDir, 'src', 'pages', 'blog'), { recursive: true });
    await writeFile(
      path.join(rootDir, 'src', 'pages', 'index.tsx'),
      'export default function Home() { return <main>Home</main>; }\n',
    );
    await writeFile(
      path.join(rootDir, 'src', 'pages', 'blog', 'index.tsx'),
      'export default function BlogIndex() { return <main>Blog</main>; }\n',
    );
    await writeFile(
      path.join(rootDir, 'src', 'pages', 'blog', '[slug].tsx'),
      'export default function BlogPost() { return <main>Post</main>; }\n',
    );

    await mkdir(path.join(rootDir, 'src', 'api', 'items'), { recursive: true });
    await writeFile(
      path.join(rootDir, 'src', 'api', 'index.ts'),
      'export function GET() { return Response.json({ root: true }); }\n',
    );
    await writeFile(
      path.join(rootDir, 'src', 'api', 'ping.ts'),
      'export function GET() { return new Response("pong"); }\n',
    );
    await writeFile(
      path.join(rootDir, 'src', 'api', 'items', 'index.ts'),
      'export function GET() { return Response.json({ items: [] }); }\n',
    );
    await writeFile(
      path.join(rootDir, 'src', 'api', 'items', '[id].ts'),
      'export function GET(_r, c) { return Response.json({ id: c.params.id }); }\n',
    );

    const config = await resolveQuireConfig(
      {
        site: { title: 'Nested Index Test' },
        output: 'server',
        adapter: { name: 'dummy-adapter' },
      },
      rootDir,
      { hasCustomHome: true },
    );
    const { docs } = await scanDocs(config);
    const sidebars = { en: resolveSidebar(docs, config, { locale: 'en' }) };

    const result = await generateQuireShell(config, { docs, sidebars });
    const routesDir = path.join(result.quireDir, 'routes');

    expect(await fileExists(path.join(routesDir, 'blog.tsx'))).toBe(false);
    const blogIndex = await readFile(path.join(routesDir, 'blog', 'index.tsx'), 'utf8');
    expect(blogIndex).toContain("createFileRoute('/blog/')");
    const blogPost = await readFile(path.join(routesDir, 'blog', '$slug.tsx'), 'utf8');
    expect(blogPost).toContain("createFileRoute('/blog/$slug')");

    expect(await fileExists(path.join(routesDir, 'api.ts'))).toBe(false);
    expect(await fileExists(path.join(routesDir, 'api', 'items.ts'))).toBe(false);
    const apiIndex = await readFile(path.join(routesDir, 'api', 'index.ts'), 'utf8');
    expect(apiIndex).toContain("createFileRoute('/api/')");
    const apiItemsIndex = await readFile(path.join(routesDir, 'api', 'items', 'index.ts'), 'utf8');
    expect(apiItemsIndex).toContain("createFileRoute('/api/items/')");
    const apiItemDetail = await readFile(path.join(routesDir, 'api', 'items', '$id.ts'), 'utf8');
    expect(apiItemDetail).toContain("createFileRoute('/api/items/$id')");
  });

  it('merges plugin mdxComponents, theme.components, and discovered or explicit user MDX components in order', async () => {
    const rootDir = await makeTempProject();
    await writeDoc(rootDir, 'docs/index.mdx', 'Docs', 'Home');
    await mkdir(path.join(rootDir, 'src', 'plugin'), { recursive: true });
    await mkdir(path.join(rootDir, 'src', 'theme'), { recursive: true });
    await mkdir(path.join(rootDir, 'src', 'mdx'), { recursive: true });
    const pluginMdx = path.join(rootDir, 'src', 'plugin', 'mdx.tsx');
    const themeMdx = path.join(rootDir, 'src', 'theme', 'mdx.tsx');
    const discoveredMdx = path.join(rootDir, 'src', 'mdx', 'components.tsx');
    const explicitMdx = path.join(rootDir, 'src', 'mdx', 'custom.tsx');
    await writeFile(pluginMdx, 'export default {};\n');
    await writeFile(themeMdx, 'export default {};\n');
    await writeFile(discoveredMdx, 'export default {};\n');
    await writeFile(explicitMdx, 'export default {};\n');

    const discoveredConfig = await resolveQuireConfig(
      {
        site: { title: 'MDX Merge Auto' },
        theme: { components: themeMdx },
        plugins: [{ name: 'mdx-plugin', mdxComponents: pluginMdx }],
      },
      rootDir,
    );
    const { docs } = await scanDocs(discoveredConfig);
    const sidebars = { en: resolveSidebar(docs, discoveredConfig, { locale: 'en' }) };

    const autoResult = await generateQuireShell(discoveredConfig, { docs, sidebars });
    const autoState = JSON.parse(
      await readFile(path.join(autoResult.quireDir, 'runtime-state.json'), 'utf8'),
    ) as { readonly runtime: { readonly mdxComponentModules: readonly string[] } };
    expect(autoState.runtime.mdxComponentModules).toEqual([pluginMdx, themeMdx, discoveredMdx]);

    const explicitConfig = await resolveQuireConfig(
      {
        site: { title: 'MDX Merge Explicit' },
        theme: { components: themeMdx },
        mdx: { components: explicitMdx },
        plugins: [{ name: 'mdx-plugin', mdxComponents: pluginMdx }],
      },
      rootDir,
    );
    const explicitResult = await generateQuireShell(explicitConfig, { docs, sidebars });
    const explicitState = JSON.parse(
      await readFile(path.join(explicitResult.quireDir, 'runtime-state.json'), 'utf8'),
    ) as { readonly runtime: { readonly mdxComponentModules: readonly string[] } };
    expect(explicitState.runtime.mdxComponentModules).toEqual([pluginMdx, themeMdx, explicitMdx]);
  });

  it('loads live remark/rehype/vitePlugins and vite config in static .quire/vite.config.mjs without server adapters', async () => {
    const rootDir = await makeTempProject();
    await writeDoc(rootDir, 'docs/index.mdx', 'Docs', 'Home');
    const configModulePath = path.join(rootDir, 'quire.config.ts');
    await writeFile(configModulePath, 'export default { site: { title: "Static Live" } };\n');

    const config = await resolveQuireConfig({ site: { title: 'Static Live' } }, rootDir);
    const { docs } = await scanDocs(config);
    const sidebars = { en: resolveSidebar(docs, config, { locale: 'en' }) };

    const result = await generateQuireShell(config, {
      docs,
      sidebars,
      configModulePath,
    });

    const viteConfig = await readFile(result.viteConfigPath, 'utf8');
    expect(viteConfig).toContain('resolveQuireConfig');
    expect(viteConfig).toContain('mergeConfig');
    expect(viteConfig).toContain('quire.config.ts');
    expect(viteConfig).toContain("configUrl.searchParams.set('quire'");
    expect(viteConfig).toContain('stripPluginData');
    expect(viteConfig).toContain('data: state.runtime.data');
    expect(viteConfig).toContain('createMdxOptions(resolvedConfig)');
    expect(viteConfig).toContain('...resolvedConfig.vitePlugins');
    expect(viteConfig).toContain('state.hasCustomHome');
    expect(viteConfig).not.toMatch(/adapter|nitro|cloudflare|wrangler/i);

    const runtimeState = JSON.parse(
      await readFile(path.join(result.quireDir, 'runtime-state.json'), 'utf8'),
    ) as { readonly hasCustomHome: boolean; readonly configRevision?: string };
    expect(runtimeState.hasCustomHome).toBe(false);
    expect(runtimeState.configRevision).toBeTruthy();
  });

  it('splits pathname, query search params, and hash fragment in generated QuireRouterLink and navigate', async () => {
    const rootDir = await makeTempProject();
    await writeDoc(rootDir, 'docs/index.mdx', 'Docs', 'Home');

    const config = await resolveQuireConfig(
      { site: { title: 'Router Target Test', base: '/quire-demo/' } },
      rootDir,
    );
    const { docs } = await scanDocs(config);
    const sidebars = { en: resolveSidebar(docs, config, { locale: 'en' }) };

    const result = await generateQuireShell(config, { docs, sidebars });
    const rootRoute = await readFile(path.join(result.quireDir, 'routes', '__root.tsx'), 'utf8');

    expect(rootRoute).toContain('function parseRouterTarget(');
    expect(rootRoute).toContain('parsed.searchParams.entries()');
    expect(rootRoute).toContain('parsed.hash.slice(1)');
    expect(rootRoute).toContain('<Link {...target} {...rest}>');
    expect(rootRoute).toContain('router.navigate(parseRouterTarget(href))');
    expect(rootRoute).not.toContain('<Link to={target}');
  });

  it('parses localized pageMeta with nested head/jsonLd and satisfies, emits buildQuirePageHead routes, and wires editUrl/zh-cn breadcrumbs', async () => {
    const rootDir = await makeTempProject();
    await writeDoc(rootDir, 'docs/en/index.mdx', 'Docs', 'English docs');
    await writeDoc(rootDir, 'docs/en/guide.mdx', 'Guide', 'English guide');
    await writeDoc(rootDir, 'docs/zh-cn/index.mdx', '文档', '中文文档');
    await writeDoc(rootDir, 'docs/zh-cn/guide.mdx', '指南', '中文指南');

    await mkdir(path.join(rootDir, 'src', 'pages'), { recursive: true });
    await writeFile(
      path.join(rootDir, 'src', 'pages', 'index.tsx'),
      [
        "import type { PageMeta } from '@judexlabs/quire/core';",
        'export const pageMeta = {',
        '  // localized titles',
        "  title: { en: 'Home EN', 'zh-cn': '中文首页' },",
        "  description: { en: 'Desc EN', 'zh-cn': '中文描述' },",
        "  head: [{ tag: 'meta', attrs: { name: 'author', content: 'Acme' } }],",
        "  jsonLd: [{ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Acme' }],",
        '} satisfies PageMeta;',
        'export default function Home() { return <main>Home</main>; }',
        '',
      ].join('\n'),
    );

    const config = await resolveQuireConfig(
      {
        site: { title: 'SEO Site', url: 'https://docs.example.com' },
        i18n: {
          defaultLocale: 'en',
          locales: {
            en: { label: 'English', lang: 'en' },
            'zh-cn': { label: '简体中文', lang: 'zh-CN' },
          },
        },
        docs: {
          editLink: {
            pattern: 'https://github.com/acme/docs/blob/main/:path',
          },
        },
      },
      rootDir,
      { hasCustomHome: true },
    );
    const { docs } = await scanDocs(config);
    const sidebars = {
      en: resolveSidebar(docs, config, { locale: 'en' }),
      'zh-cn': resolveSidebar(docs, config, { locale: 'zh-cn' }),
    };

    const result = await generateQuireShell(config, { docs, sidebars });
    const zhHomeRoute = await readFile(
      path.join(result.quireDir, 'routes', 'zh-cn', 'index.tsx'),
      'utf8',
    );
    expect(zhHomeRoute).toContain('buildQuirePageHead');
    expect(zhHomeRoute).toContain('中文首页');
    expect(zhHomeRoute).toContain('中文描述');
    expect(zhHomeRoute).toContain('SoftwareApplication');
    expect(zhHomeRoute).toContain('"author"');
    expect(zhHomeRoute).toContain('const PAGE_LOCALE = "zh-cn";');

    const docsRoute = await readFile(path.join(result.quireDir, 'routes', 'docs', '$.tsx'), 'utf8');
    expect(docsRoute).toContain('buildQuirePageHead');
    expect(docsRoute).toContain('editUrl={entry.editUrl}');
    expect(docsRoute).toContain('filePath={entry.filePath}');

    const plugin = createQuireVitePlugin(config, { docs, sidebars, data: {} });
    const singlePlugin = Array.isArray(plugin) ? plugin[0] : plugin;
    if (
      !singlePlugin ||
      typeof singlePlugin !== 'object' ||
      !('resolveId' in singlePlugin) ||
      !('load' in singlePlugin)
    ) {
      throw new Error('Expected a Vite plugin object.');
    }
    const resolveId = singlePlugin.resolveId as (id: string) => string | null;
    const load = singlePlugin.load as (id: string) => string | null;
    const manifestCode = load(resolveId('virtual:quire/docs-manifest') ?? '') ?? '';
    expect(manifestCode).toContain('"filePath":"docs/zh-cn/guide.mdx"');
    expect(manifestCode).toContain(
      '"editUrl":"https://github.com/acme/docs/blob/main/docs/zh-cn/guide.mdx"',
    );
    expect(manifestCode).toContain('"label":"文档"');
  });
});
