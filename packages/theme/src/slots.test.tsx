import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
  DocsArticlePage,
  NotFoundView,
  QuireContextProvider,
  QuireNavigationProvider,
  QuireThemeProvider,
  SiteShell,
  useQuireConfig,
  useQuireData,
  useQuireLocale,
  useQuireSlotOptions,
  type QuireDocSlotProps,
  type QuireFooterSlotProps,
  type QuireNotFoundSlotProps,
  type QuireSiteConfig,
  type QuireSlotProps,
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

interface CustomSlotOptions {
  readonly brandLabel: string;
  readonly actionText: string;
}

const config: QuireSiteConfig = {
  site: { title: 'Default Brand', base: '/', trailingSlash: 'never' },
  docs: { basePath: '/docs', sidebar: [] },
  theme: {
    nav: [{ label: 'Docs', href: '/docs' }],
    footer: { copyright: 'Default copyright' },
    slotOptions: { brandLabel: 'Custom Brand Co', actionText: 'Status Page' },
    defaultColorMode: 'light',
  },
  data: { version: '1.2.3' },
  search: { provider: 'pagefind' },
};

describe('QuireThemeProvider slots & contexts', () => {
  it('exposes config, locale, data, and slotOptions via hooks', () => {
    function Inspector() {
      const cfg = useQuireConfig();
      const loc = useQuireLocale();
      const data = useQuireData<{ readonly version: string }>();
      const opts = useQuireSlotOptions<CustomSlotOptions>();
      return (
        <div>
          <span>{cfg.site.title}</span>
          <span>{loc.code}</span>
          <span>{loc.isMultiLocale ? 'multi' : 'single'}</span>
          <span>{data.version}</span>
          <span>{opts.brandLabel}</span>
        </div>
      );
    }

    render(
      <QuireContextProvider config={config}>
        <Inspector />
      </QuireContextProvider>,
    );

    expect(screen.getByText('Default Brand')).toBeTruthy();
    expect(screen.getByText('en')).toBeTruthy();
    expect(screen.getByText('single')).toBeTruthy();
    expect(screen.getByText('1.2.3')).toBeTruthy();
    expect(screen.getByText('Custom Brand Co')).toBeTruthy();
  });

  it('replaces or augments chrome slots and passes typed slotOptions', () => {
    function CustomBrand({ slotOptions }: QuireSlotProps) {
      return <span>{String(slotOptions['brandLabel'])}</span>;
    }
    function CustomActions({ slotOptions }: QuireSlotProps) {
      return <button type="button">{String(slotOptions['actionText'])}</button>;
    }
    function CustomExtra() {
      return <div data-testid="header-extra">Release notice</div>;
    }
    function CustomFooter({ footer, slotOptions }: QuireFooterSlotProps) {
      return (
        <footer data-testid="custom-footer">
          {footer.copyright} — {String(slotOptions['brandLabel'])}
        </footer>
      );
    }
    function CustomSidebarTop() {
      return <div data-testid="sidebar-top">Sidebar Top</div>;
    }
    function CustomSidebarBottom() {
      return <div data-testid="sidebar-bottom">Sidebar Bottom</div>;
    }
    function CustomDocHeaderBefore({ title, slotOptions }: QuireDocSlotProps) {
      return (
        <div data-testid="doc-before">
          Before: {title} ({String(slotOptions['brandLabel'])})
        </div>
      );
    }
    function CustomDocFooterAfter({ title }: QuireDocSlotProps) {
      return <div data-testid="doc-after">After: {title}</div>;
    }
    function CustomNotFound({ pathname, slotOptions }: QuireNotFoundSlotProps) {
      return (
        <div data-testid="custom-404">
          Missing {pathname} on {String(slotOptions['brandLabel'])}
        </div>
      );
    }

    render(
      <QuireNavigationProvider pathname="/docs/getting-started" base="/">
        <QuireContextProvider config={config}>
          <QuireThemeProvider
            storage={createMemoryStorage()}
            slots={{
              HeaderBrand: CustomBrand,
              HeaderActions: CustomActions,
              HeaderExtra: CustomExtra,
              SidebarTop: CustomSidebarTop,
              SidebarBottom: CustomSidebarBottom,
              DocHeaderBefore: CustomDocHeaderBefore,
              DocFooterAfter: CustomDocFooterAfter,
              Footer: CustomFooter,
              NotFound: CustomNotFound,
            }}
          >
            <SiteShell>
              <DocsArticlePage
                title="Getting Started"
                sidebar={[{ title: 'Guide', items: [{ title: 'Intro', slug: 'intro' }] }]}
                toc={[]}
              >
                <p>Doc body</p>
              </DocsArticlePage>
              <NotFoundView />
            </SiteShell>
          </QuireThemeProvider>
        </QuireContextProvider>
      </QuireNavigationProvider>,
    );

    expect(screen.getByText('Custom Brand Co')).toBeTruthy();
    expect(screen.queryByText('Default Brand')).toBeNull();
    expect(screen.getByRole('button', { name: 'Status Page' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /switch theme/i })).toBeTruthy();
    expect(screen.getByTestId('header-extra').textContent).toContain('Release notice');
    expect(screen.getByTestId('custom-footer').textContent).toContain(
      'Default copyright — Custom Brand Co',
    );
    expect(screen.getByTestId('sidebar-top').textContent).toBe('Sidebar Top');
    expect(screen.getByTestId('sidebar-bottom').textContent).toBe('Sidebar Bottom');
    expect(screen.getByTestId('doc-before').textContent).toContain(
      'Before: Getting Started (Custom Brand Co)',
    );
    expect(screen.getByTestId('doc-after').textContent).toContain('After: Getting Started');
    expect(screen.getByTestId('custom-404').textContent).toContain(
      'Missing /docs/getting-started on Custom Brand Co',
    );
  });
});
