import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
  NotFoundView,
  QUIRE_THEME_STORAGE_KEY,
  QuireContextProvider,
  QuireLink,
  QuireNavigationProvider,
  QuireThemeProvider,
  SearchDialog,
  SiteShell,
  THEME_INIT_SCRIPT,
  buildQuirePageHead,
  createThemeInitScript,
  resolvePagefindScriptUrl,
  type PagefindModule,
  type QuireLinkProps,
  type QuireSiteConfig,
} from './index.ts';

afterEach(() => {
  cleanup();
});

function createMemoryStorage(initial?: Record<string, string>): {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
} {
  const map = new Map(Object.entries(initial ?? {}));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

function makeConfig(overrides?: Partial<QuireSiteConfig>): QuireSiteConfig {
  return {
    site: {
      title: 'Acme Docs',
      description: 'Generic product docs',
      base: '/',
      trailingSlash: 'never',
    },
    docs: {
      basePath: '/docs',
      sidebar: [],
    },
    theme: {
      nav: [
        { label: 'Guides', href: '/docs' },
        { label: 'API', href: '/api' },
      ],
      footer: {
        copyright: '© 2026 Acme Inc.',
        links: [{ label: 'Privacy', href: '/privacy' }],
      },
      slotOptions: {},
      defaultColorMode: 'system',
    },
    search: {
      provider: 'pagefind',
    },
    ...overrides,
  };
}

describe('SiteShell', () => {
  it('renders generic header, nav, theme switcher, search trigger, and footer via QuireNavigationProvider without TanStack Router', () => {
    const visited: string[] = [];
    function CustomLink({ href, children, ...rest }: QuireLinkProps) {
      return (
        <a
          href={href}
          data-custom-link="true"
          onClick={(event) => {
            event.preventDefault();
            visited.push(href);
          }}
          {...rest}
        >
          {children}
        </a>
      );
    }

    const config = makeConfig();
    render(
      <QuireNavigationProvider
        Link={CustomLink}
        pathname="/docs"
        base="/"
        navigate={(href) => {
          visited.push(href);
        }}
      >
        <QuireContextProvider config={config}>
          <QuireThemeProvider storage={createMemoryStorage()}>
            <SiteShell>
              <p>Body content</p>
            </SiteShell>
          </QuireThemeProvider>
        </QuireContextProvider>
      </QuireNavigationProvider>,
    );

    expect(screen.getByRole('banner')).toBeTruthy();
    expect(screen.getByText('Acme Docs')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Guides' }).getAttribute('data-custom-link')).toBe(
      'true',
    );
    expect(screen.getByRole('link', { name: 'Guides' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('button', { name: /switch theme/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /search/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /language|locale/i })).toBeNull();
    expect(screen.getByText('© 2026 Acme Inc.')).toBeTruthy();
    expect(screen.getByText('Body content')).toBeTruthy();

    fireEvent.click(screen.getByRole('link', { name: 'API' }));
    expect(visited).toContain('/api');
  });

  it('shows locale switcher only when i18n defines more than one locale and navigates to localized path', async () => {
    const navigated: string[] = [];
    const config = makeConfig({
      site: {
        title: 'Acme Docs',
        base: '/docs-site/',
        trailingSlash: 'never',
      },
      i18n: {
        defaultLocale: 'en',
        locales: {
          en: { code: 'en', label: 'English', lang: 'en', direction: 'ltr' },
          'zh-cn': { code: 'zh-cn', label: '简体中文', lang: 'zh-CN', direction: 'ltr' },
        },
      },
    });

    render(
      <QuireNavigationProvider
        pathname="/docs/intro"
        base="/docs-site/"
        navigate={(href) => {
          navigated.push(href);
        }}
      >
        <QuireContextProvider config={config} locale="en">
          <QuireThemeProvider storage={createMemoryStorage()}>
            <SiteShell>
              <p>Localized content</p>
            </SiteShell>
          </QuireThemeProvider>
        </QuireContextProvider>
      </QuireNavigationProvider>,
    );

    const localeButton = screen.getByRole('button', { name: /language|locale/i });
    fireEvent.click(localeButton);

    const zhOption = await screen.findByText('简体中文');
    fireEvent.click(zhOption);

    expect(navigated).toEqual(['/docs-site/zh-cn/docs/intro']);
  });

  it('hides search trigger when search provider is none', () => {
    const config = makeConfig({ search: { provider: 'none' } });
    render(
      <QuireNavigationProvider pathname="/" base="/">
        <QuireContextProvider config={config}>
          <QuireThemeProvider storage={createMemoryStorage()}>
            <SiteShell>
              <p>No search</p>
            </SiteShell>
          </QuireThemeProvider>
        </QuireContextProvider>
      </QuireNavigationProvider>,
    );

    expect(screen.queryByRole('button', { name: /search/i })).toBeNull();
  });

  it('exposes primary nav links in a mobile navigation menu trigger', async () => {
    const config = makeConfig();
    render(
      <QuireNavigationProvider pathname="/docs" base="/">
        <QuireContextProvider config={config}>
          <QuireThemeProvider storage={createMemoryStorage()}>
            <SiteShell>
              <p>Mobile nav test</p>
            </SiteShell>
          </QuireThemeProvider>
        </QuireContextProvider>
      </QuireNavigationProvider>,
    );

    const menuButton = screen.getByRole('button', { name: /navigation menu/i });
    fireEvent.click(menuButton);

    const guidesItem = await screen.findByRole('menuitem', { name: 'Guides' });
    const apiItem = screen.getByRole('menuitem', { name: 'API' });
    expect(guidesItem.getAttribute('href')).toBe('/docs');
    expect(apiItem.getAttribute('href')).toBe('/api');
  });

  it('contains zero organization branding strings in default theme init script', () => {
    expect(THEME_INIT_SCRIPT).toContain(QUIRE_THEME_STORAGE_KEY);
    expect(THEME_INIT_SCRIPT).toContain('prefers-color-scheme: dark');
    expect(THEME_INIT_SCRIPT.toLowerCase()).not.toContain('judex');
    const custom = createThemeInitScript({ defaultColorMode: 'dark', storageKey: 'custom-key' });
    expect(custom).toContain('custom-key');
    expect(custom).toContain("'dark'");
  });
});

describe('SearchDialog', () => {
  it('resolves Pagefind script URL respecting subpath base', () => {
    expect(resolvePagefindScriptUrl('/')).toBe('/pagefind/pagefind.js');
    expect(resolvePagefindScriptUrl('/quire')).toBe('/quire/pagefind/pagefind.js');
    expect(resolvePagefindScriptUrl('/quire/')).toBe('/quire/pagefind/pagefind.js');
  });

  it('loads ${base}pagefind/pagefind.js and filters results by active locale', async () => {
    const loadedUrls: string[] = [];
    const searchCalls: Array<{ query: string; filters: unknown }> = [];
    const fakePagefind: PagefindModule = {
      async search(query, options) {
        searchCalls.push({ query, filters: options?.filters });
        return {
          results: [
            {
              id: 'en-doc',
              async data() {
                return {
                  url: '/quire/docs/intro/',
                  meta: { title: 'English Intro', lang: 'en' },
                  excerpt: '<mark>Quire</mark> guide in English',
                };
              },
            },
            {
              id: 'zh-doc',
              async data() {
                return {
                  url: '/quire/zh-cn/docs/intro/',
                  meta: { title: '中文简介', lang: 'zh-cn' },
                  excerpt: '<mark>Quire</mark> 中文指南',
                };
              },
            },
          ],
        };
      },
    };

    const config = makeConfig({
      site: { title: 'Quire', base: '/quire/', trailingSlash: 'never' },
      i18n: {
        defaultLocale: 'en',
        locales: {
          en: { code: 'en', label: 'English', lang: 'en', direction: 'ltr' },
          'zh-cn': { code: 'zh-cn', label: '简体中文', lang: 'zh-CN', direction: 'ltr' },
        },
      },
    });

    render(
      <QuireNavigationProvider pathname="/quire/zh-cn/docs/intro" base="/quire/">
        <QuireContextProvider config={config} locale="zh-cn">
          <QuireThemeProvider storage={createMemoryStorage()}>
            <SearchDialog
              open
              onOpenChange={() => {}}
              loadPagefind={async (url) => {
                loadedUrls.push(url);
                return fakePagefind;
              }}
            />
          </QuireThemeProvider>
        </QuireContextProvider>
      </QuireNavigationProvider>,
    );

    const input = screen.getByRole('combobox', { name: /搜索文档/i });
    fireEvent.change(input, { target: { value: 'Quire' } });

    await waitFor(() => {
      expect(loadedUrls).toEqual(['/quire/pagefind/pagefind.js']);
    });

    expect(searchCalls[0]?.query).toBe('Quire');
    expect(searchCalls[0]?.filters).toEqual({ lang: ['zh-cn'] });
    expect(await screen.findByText('中文简介')).toBeTruthy();
    expect(screen.queryByText('English Intro')).toBeNull();
  });

  it('caches the Pagefind loader across sequential searches and retries after rejection', async () => {
    let loadCount = 0;
    const fakePagefind: PagefindModule = {
      async search(query) {
        return {
          results: [
            {
              id: `hit-${query}`,
              async data() {
                return {
                  url: '/docs/intro',
                  meta: { title: `Result for ${query}` },
                };
              },
            },
          ],
        };
      },
    };

    const config = makeConfig();
    render(
      <QuireNavigationProvider pathname="/" base="/">
        <QuireContextProvider config={config}>
          <QuireThemeProvider storage={createMemoryStorage()}>
            <SearchDialog
              open
              onOpenChange={() => {}}
              loadPagefind={async () => {
                loadCount += 1;
                return fakePagefind;
              }}
            />
          </QuireThemeProvider>
        </QuireContextProvider>
      </QuireNavigationProvider>,
    );

    const input = screen.getByRole('combobox', { name: /search/i });
    fireEvent.change(input, { target: { value: 'first' } });
    expect(await screen.findByText('Result for first')).toBeTruthy();

    fireEvent.change(input, { target: { value: 'second' } });
    expect(await screen.findByText('Result for second')).toBeTruthy();
    expect(loadCount).toBe(1);

    cleanup();

    let attempt = 0;
    render(
      <QuireNavigationProvider pathname="/" base="/">
        <QuireContextProvider config={config}>
          <QuireThemeProvider storage={createMemoryStorage()}>
            <SearchDialog
              open
              onOpenChange={() => {}}
              loadPagefind={async () => {
                attempt += 1;
                if (attempt === 1) {
                  throw new Error('temporary network failure');
                }
                return fakePagefind;
              }}
            />
          </QuireThemeProvider>
        </QuireContextProvider>
      </QuireNavigationProvider>,
    );

    const retryInput = screen.getByRole('combobox', { name: /search/i });
    fireEvent.change(retryInput, { target: { value: 'boom' } });
    expect(await screen.findByText(/search is currently unavailable/i)).toBeTruthy();

    fireEvent.change(retryInput, { target: { value: 'recovered' } });
    expect(await screen.findByText('Result for recovered')).toBeTruthy();
    expect(attempt).toBe(2);
  });

  it('adds rel="noopener noreferrer" to internal QuireLink with target="_blank" and preserves explicit rel', () => {
    render(
      <QuireNavigationProvider pathname="/" base="/sub/">
        <QuireLink href="/docs" target="_blank">
          Internal Blank
        </QuireLink>
        <QuireLink href="/guide" target="_blank" rel="nofollow">
          Explicit Rel
        </QuireLink>
      </QuireNavigationProvider>,
    );

    const internalBlank = screen.getByRole('link', { name: 'Internal Blank' });
    expect(internalBlank.getAttribute('href')).toBe('/sub/docs');
    expect(internalBlank.getAttribute('rel')).toBe('noopener noreferrer');

    const explicitRel = screen.getByRole('link', { name: 'Explicit Rel' });
    expect(explicitRel.getAttribute('href')).toBe('/sub/guide');
    expect(explicitRel.getAttribute('rel')).toBe('nofollow');
  });

  it('localizes SiteHeader nav, brand link, theme switcher, and NotFoundView in zh-cn with exact home match', async () => {
    const config = makeConfig({
      site: { title: 'Acme Docs', base: '/docs-site/', trailingSlash: 'never' },
      i18n: {
        defaultLocale: 'en',
        locales: {
          en: { code: 'en', label: 'English', lang: 'en', direction: 'ltr' },
          'zh-cn': { code: 'zh-cn', label: '简体中文', lang: 'zh-CN', direction: 'ltr' },
        },
      },
      theme: {
        nav: [
          { label: { en: 'Home', 'zh-cn': '首页' }, href: '/' },
          { label: { en: 'Docs', 'zh-cn': '文档' }, href: '/docs' },
        ],
        footer: {
          copyright: { en: '© Acme', 'zh-cn': '© Acme 中文' },
          links: [{ label: { en: 'Privacy', 'zh-cn': '隐私' }, href: '/privacy' }],
        },
      },
    });

    render(
      <QuireNavigationProvider pathname="/docs-site/zh-cn/docs/intro" base="/docs-site/">
        <QuireContextProvider config={config} locale="zh-cn">
          <QuireThemeProvider storage={createMemoryStorage()}>
            <SiteShell>
              <NotFoundView />
            </SiteShell>
          </QuireThemeProvider>
        </QuireContextProvider>
      </QuireNavigationProvider>,
    );

    const homeNav = screen.getByRole('link', { name: '首页' });
    expect(homeNav.getAttribute('href')).toBe('/docs-site/zh-cn');
    expect(homeNav.getAttribute('aria-current')).toBeNull();

    const docsNav = screen.getByRole('link', { name: '文档' });
    expect(docsNav.getAttribute('href')).toBe('/docs-site/zh-cn/docs');
    expect(docsNav.getAttribute('aria-current')).toBe('page');

    expect(screen.getByRole('link', { name: 'Acme Docs' }).getAttribute('href')).toBe(
      '/docs-site/zh-cn',
    );
    expect(screen.getByRole('button', { name: '搜索文档' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '切换主题' })).toBeTruthy();
    expect(screen.getByText('© Acme 中文')).toBeTruthy();
    expect(screen.getByRole('link', { name: '隐私' }).getAttribute('href')).toBe(
      '/docs-site/zh-cn/privacy',
    );
    expect(screen.getByRole('heading', { level: 1, name: '页面未找到' })).toBeTruthy();
    expect(screen.getByRole('link', { name: '返回首页' }).getAttribute('href')).toBe(
      '/docs-site/zh-cn',
    );
  });
});

describe('buildQuirePageHead', () => {
  it('emits canonical, hreflang alternates, OpenGraph, Twitter, and escaped JSON-LD tags', () => {
    const config = makeConfig({
      site: {
        title: 'Acme Docs',
        description: 'Docs site',
        url: 'https://docs.example.com',
        base: '/',
        trailingSlash: 'never',
      },
      i18n: {
        defaultLocale: 'en',
        locales: {
          en: { code: 'en', label: 'English', lang: 'en', direction: 'ltr' },
          'zh-cn': { code: 'zh-cn', label: '简体中文', lang: 'zh-CN', direction: 'ltr' },
        },
      },
      seo: {
        ogImage: '/og-image.png',
        ogImageAlt: { en: 'Acme Cover', 'zh-cn': 'Acme 封面' },
        ogSiteName: { en: 'Acme Docs', 'zh-cn': 'Acme 文档' },
        twitterCard: 'summary_large_image',
        jsonLd: [
          { '@context': 'https://schema.org', '@type': 'Organization', name: 'Acme <Labs>' },
        ],
      },
    });

    const head = buildQuirePageHead({
      config,
      title: 'Guide | Acme Docs',
      description: 'Guide description',
      routePath: '/zh-cn/docs/guide',
      locale: 'zh-cn',
      isDoc: true,
      jsonLd: [{ '@context': 'https://schema.org', '@type': 'TechArticle', headline: 'Guide' }],
    });

    expect(head.links).toEqual([
      { rel: 'canonical', href: 'https://docs.example.com/zh-cn/docs/guide' },
      { rel: 'alternate', hrefLang: 'en', href: 'https://docs.example.com/docs/guide' },
      { rel: 'alternate', hrefLang: 'zh-CN', href: 'https://docs.example.com/zh-cn/docs/guide' },
      { rel: 'alternate', hrefLang: 'x-default', href: 'https://docs.example.com/docs/guide' },
    ]);
    expect(head.meta).toEqual(
      expect.arrayContaining([
        { title: 'Guide | Acme Docs' },
        { property: 'og:type', content: 'article' },
        { property: 'og:site_name', content: 'Acme 文档' },
        { property: 'og:locale', content: 'zh_CN' },
        { property: 'og:url', content: 'https://docs.example.com/zh-cn/docs/guide' },
        { property: 'og:image', content: 'https://docs.example.com/og-image.png' },
        { property: 'og:image:alt', content: 'Acme 封面' },
        { name: 'twitter:card', content: 'summary_large_image' },
      ]),
    );
    expect(head.scripts).toHaveLength(2);
    expect(String(head.scripts[0]?.['children'])).toContain('\\u003cLabs>');
    expect(String(head.scripts[0]?.['children'])).not.toContain('<Labs>');

    const noindexHead = buildQuirePageHead({
      config,
      title: 'Hidden',
      routePath: '/hidden',
      locale: 'en',
      noindex: true,
    });
    expect(noindexHead.links).toEqual([]);
    expect(noindexHead.meta).toEqual(
      expect.arrayContaining([{ name: 'robots', content: 'noindex, nofollow' }]),
    );
  });
});
