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
});
