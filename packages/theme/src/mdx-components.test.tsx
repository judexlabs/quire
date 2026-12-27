import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
  DEFAULT_MDX_COMPONENTS,
  DocsArticlePage,
  QuireContextProvider,
  QuireNavigationProvider,
  QuireThemeProvider,
  type QuireSiteConfig,
} from './index.ts';

afterEach(() => {
  cleanup();
});

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

const subpathConfig: QuireSiteConfig = {
  site: { title: 'Subpath Docs', base: '/quire/', trailingSlash: 'never' },
  docs: { basePath: '/docs', sidebar: [] },
  theme: { nav: [], footer: {}, slotOptions: {}, defaultColorMode: 'light' },
  search: { provider: 'pagefind' },
};

describe('DocsArticlePage & DEFAULT_MDX_COMPONENTS', () => {
  it('renders breadcrumbs, sidebar, TOC, prev/next pagination, and MDX primitives', () => {
    const {
      Aside,
      Badge,
      Card,
      CardGrid,
      Steps,
      Tabs,
      TabItem,
      pre: Pre,
      table: Table,
      a: Anchor,
    } = DEFAULT_MDX_COMPONENTS;

    render(
      <QuireNavigationProvider pathname="/quire/docs/setup" base="/quire/">
        <QuireContextProvider config={subpathConfig}>
          <QuireThemeProvider storage={createMemoryStorage()}>
            <DocsArticlePage
              title="Setup Guide"
              description="Install and configure."
              breadcrumbs={[
                { label: 'Docs', href: '/docs' },
                { label: 'Setup Guide', href: null },
              ]}
              sidebar={[
                {
                  title: 'Start',
                  items: [
                    { title: 'Intro', slug: '' },
                    { title: 'Setup', slug: 'setup' },
                  ],
                },
              ]}
              toc={[{ id: 'install', text: 'Install', depth: 2 }]}
              prev={{ label: 'Intro', href: '/docs' }}
              next={{ label: 'Deploy', href: '/docs/deploy' }}
            >
              <Aside type="tip" title="Fast start">
                Use pnpm.
              </Aside>
              <Badge variant="note">v1</Badge>
              <CardGrid>
                <Card title="CLI" description="Command line" href="/docs/cli" />
              </CardGrid>
              <Steps>
                <ol>
                  <li>Step one</li>
                </ol>
              </Steps>
              <Tabs>
                <TabItem value="npm" label="npm">
                  <p>npm install</p>
                </TabItem>
                <TabItem value="pnpm" label="pnpm">
                  <p>pnpm add</p>
                </TabItem>
              </Tabs>
              <Pre data-lang="bash" data-title="Install">
                <code>pnpm add quire</code>
              </Pre>
              <Table>
                <thead>
                  <tr>
                    <th>Option</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>base</td>
                  </tr>
                </tbody>
              </Table>
              <p>
                <Anchor href="/docs/guide">Internal Guide</Anchor>
                <Anchor href="https://example.org/docs">External Link</Anchor>
                <Anchor href="#install">Anchor Link</Anchor>
                <Anchor href="/quire/docs/already">Already Prefixed</Anchor>
              </p>
            </DocsArticlePage>
          </QuireThemeProvider>
        </QuireContextProvider>
      </QuireNavigationProvider>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Setup Guide' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Documentation navigation' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'On this page' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Documentation pagination' })).toBeTruthy();
    expect(screen.getByRole('note', { name: 'Fast start' })).toBeTruthy();
    expect(screen.getByText('v1')).toBeTruthy();
    expect(screen.getByRole('link', { name: /CLI/ }).getAttribute('href')).toBe('/quire/docs/cli');
    expect(screen.getByText('Step one')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Scrollable table' })).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'pnpm' }));
    expect(screen.getByText('pnpm add')).toBeTruthy();

    expect(screen.getByRole('link', { name: 'Internal Guide' }).getAttribute('href')).toBe(
      '/quire/docs/guide',
    );
    expect(screen.getByRole('link', { name: 'External Link' }).getAttribute('href')).toBe(
      'https://example.org/docs',
    );
    expect(screen.getByRole('link', { name: 'Anchor Link' }).getAttribute('href')).toBe('#install');
    expect(screen.getByRole('link', { name: 'Already Prefixed' }).getAttribute('href')).toBe(
      '/quire/docs/already',
    );
  });

  it('normalizes sidebar item hrefs and active currentHref against navigation.base consistently', () => {
    const rootBaseConfig: QuireSiteConfig = {
      site: { title: 'Root Base Config', base: '/', trailingSlash: 'never' },
      docs: { basePath: '/docs', sidebar: [] },
      theme: { nav: [], footer: {}, slotOptions: {}, defaultColorMode: 'light' },
      search: { provider: 'pagefind' },
    };

    render(
      <QuireNavigationProvider pathname="/override/docs/setup" base="/override/">
        <QuireContextProvider config={rootBaseConfig}>
          <QuireThemeProvider storage={createMemoryStorage()}>
            <DocsArticlePage
              title="Setup Guide"
              sidebar={[
                {
                  title: 'Start',
                  items: [
                    { title: 'Intro', slug: '' },
                    { title: 'Setup', slug: 'setup' },
                  ],
                },
              ]}
              toc={[]}
            >
              <p>Body</p>
            </DocsArticlePage>
          </QuireThemeProvider>
        </QuireContextProvider>
      </QuireNavigationProvider>,
    );

    const setupLink = screen.getByRole('link', { name: 'Setup' });
    expect(setupLink.getAttribute('href')).toBe('/override/docs/setup');
    expect(setupLink.getAttribute('aria-current')).toBe('page');
  });

  it('supports Badge text/label props, Card string icon names, zh-cn UI labels, editUrl, and DocFooterAfter context', () => {
    const { Badge, Card } = DEFAULT_MDX_COMPONENTS;
    const seenSlotProps: Array<Record<string, unknown>> = [];

    const zhConfig: QuireSiteConfig = {
      site: { title: '中文站点', base: '/', trailingSlash: 'never' },
      i18n: {
        defaultLocale: 'en',
        locales: {
          en: { code: 'en', label: 'English', lang: 'en', direction: 'ltr' },
          'zh-cn': { code: 'zh-cn', label: '简体中文', lang: 'zh-CN', direction: 'ltr' },
        },
      },
      docs: {
        basePath: '/docs',
        editLink: {
          pattern: 'https://github.com/acme/docs/blob/main/:path',
        },
      },
      theme: { nav: [], footer: {}, slotOptions: {}, defaultColorMode: 'light' },
      search: { provider: 'pagefind' },
    };

    render(
      <QuireNavigationProvider pathname="/zh-cn/docs/setup" base="/">
        <QuireContextProvider config={zhConfig} locale="zh-cn">
          <QuireThemeProvider
            storage={createMemoryStorage()}
            slots={{
              DocFooterAfter(props) {
                seenSlotProps.push({
                  slug: props.slug,
                  filePath: props.filePath,
                  markdownPath: props.markdownPath,
                  editUrl: props.editUrl,
                });
                return <div data-testid="doc-footer-slot">Footer hook</div>;
              },
            }}
          >
            <DocsArticlePage
              title="安装指南"
              slug="setup"
              filePath="docs/zh-cn/setup.mdx"
              markdownPath="/zh-cn/docs/setup.md"
              sidebar={[
                {
                  title: '开始',
                  items: [{ title: '安装指南', slug: 'setup' }],
                },
              ]}
              toc={[{ id: 'step-1', text: '第一步', depth: 2 }]}
              breadcrumbs={[
                { label: '文档', href: '/zh-cn/docs' },
                { label: '安装指南', href: null },
              ]}
              prev={{ label: '概览', href: '/zh-cn/docs' }}
              next={{ label: '配置', href: '/zh-cn/docs/config' }}
            >
              <Badge text="MIT" variant="note" />
              <Badge label="v2" variant="tip" />
              <Card title="安全警告" icon="warning" description="请注意" href="/zh-cn/docs/sec" />
            </DocsArticlePage>
          </QuireThemeProvider>
        </QuireContextProvider>
      </QuireNavigationProvider>,
    );

    expect(screen.getByText('MIT')).toBeTruthy();
    expect(screen.getByText('v2')).toBeTruthy();
    expect(document.querySelector('[data-card-icon="warning"] svg')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: '面包屑导航' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: '文档导航' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: '本页目录' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: '文档分页' })).toBeTruthy();
    expect(screen.getByText('上一页')).toBeTruthy();
    expect(screen.getByText('下一页')).toBeTruthy();

    const editLink = screen.getByRole('link', { name: '在 GitHub 上编辑此页' });
    expect(editLink.getAttribute('href')).toBe(
      'https://github.com/acme/docs/blob/main/docs/zh-cn/setup.mdx',
    );
    expect(screen.getByTestId('doc-footer-slot')).toBeTruthy();
    expect(seenSlotProps).toEqual([
      {
        slug: 'setup',
        filePath: 'docs/zh-cn/setup.mdx',
        markdownPath: '/zh-cn/docs/setup.md',
        editUrl: 'https://github.com/acme/docs/blob/main/docs/zh-cn/setup.mdx',
      },
    ]);
  });
});
