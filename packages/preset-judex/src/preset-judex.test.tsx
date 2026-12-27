import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  resolveQuireConfig,
  type QuireCheckContext,
  type ResolvedQuireConfig,
} from '@judexlabs/quire/core';
import {
  QuireContextProvider,
  QuireNavigationProvider,
  QuireThemeProvider,
  type QuireLinkProps,
  type QuireSiteConfig,
} from '@judexlabs/quire/theme';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
  ECOSYSTEM_CATALOG_URL,
  STATIC_ECOSYSTEM_CATALOG,
  judexPreset,
  resolveEcosystemHref,
  resolveOrgHomeHref,
  runJudexHygieneChecks,
  validateEcosystemCatalog,
  type EcosystemCatalog,
} from './index.ts';
import { EcosystemSwitcher, Footer, HeaderBrand, JUDEX_THEME_SLOTS } from './slots/index.tsx';

const tempDirs: string[] = [];

afterEach(async () => {
  cleanup();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'quire-preset-judex-'));
  tempDirs.push(dir);
  return dir;
}

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

function makeSiteConfig(locale: 'en' | 'zh-cn' = 'en'): QuireSiteConfig {
  return {
    site: {
      title: 'Quire',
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
    theme: {
      slotOptions: {
        judex: {
          product: 'quire',
          repoUrl: 'https://github.com/judexlabs/quire',
          orgHomeUrl: 'https://judexlabs.com',
          charterUrl: 'https://github.com/judexlabs/.github/blob/release/CHARTER.md',
        },
      },
      footer: {
        copyright: locale === 'zh-cn' ? '© 2026 Judex Labs' : '© 2026 Judex Labs',
      },
    },
  };
}

function createJsonResponse(payload: unknown, ok = true): Response {
  return new Response(JSON.stringify(payload), {
    status: ok ? 200 : 500,
    headers: { 'content-type': 'application/json' },
  });
}

describe('STATIC_ECOSYSTEM_CATALOG and validator', () => {
  it('ships 8 products including quire live at https://quire.judexlabs.com', () => {
    expect(STATIC_ECOSYSTEM_CATALOG.items).toHaveLength(8);
    const quire = STATIC_ECOSYSTEM_CATALOG.items.find((item) => item.id === 'quire');
    expect(quire).toEqual({
      id: 'quire',
      group: 'foundation',
      name: 'Quire',
      subtitle: {
        en: 'Minimal AI-native docs engine',
        'zh-cn': '极简 AI 原生文档引擎',
      },
      status: 'live',
      href: 'https://quire.judexlabs.com',
      supportsLocalePrefix: true,
      docsHref: 'https://quire.judexlabs.com/docs',
      repoUrl: 'https://github.com/judexlabs/quire',
    });
  });

  it('rejects malformed, untrusted, or internal remote catalog payloads', () => {
    const internalAdminHost = ['curia', 'judexlabs', 'com'].join('.');
    const internalIdHost = ['id', 'judexlabs', 'com'].join('.');

    expect(validateEcosystemCatalog(null)).toBeNull();
    expect(validateEcosystemCatalog({ ...STATIC_ECOSYSTEM_CATALOG, schemaVersion: 2 })).toBeNull();
    expect(validateEcosystemCatalog({ ...STATIC_ECOSYSTEM_CATALOG, groups: [] })).toBeNull();
    expect(validateEcosystemCatalog({ ...STATIC_ECOSYSTEM_CATALOG, items: [] })).toBeNull();
    expect(
      validateEcosystemCatalog({
        ...STATIC_ECOSYSTEM_CATALOG,
        items: [{ ...STATIC_ECOSYSTEM_CATALOG.items[0], href: 'https://evil.example/phish' }],
      }),
    ).toBeNull();
    expect(
      validateEcosystemCatalog({
        ...STATIC_ECOSYSTEM_CATALOG,
        items: [{ ...STATIC_ECOSYSTEM_CATALOG.items[0], href: 'http://quire.judexlabs.com' }],
      }),
    ).toBeNull();
    expect(
      validateEcosystemCatalog({
        ...STATIC_ECOSYSTEM_CATALOG,
        items: [{ ...STATIC_ECOSYSTEM_CATALOG.items[0], href: `https://${internalAdminHost}` }],
      }),
    ).toBeNull();
    expect(
      validateEcosystemCatalog({
        ...STATIC_ECOSYSTEM_CATALOG,
        items: [{ ...STATIC_ECOSYSTEM_CATALOG.items[0], href: `https://${internalIdHost}` }],
      }),
    ).toBeNull();
    expect(
      validateEcosystemCatalog({
        ...STATIC_ECOSYSTEM_CATALOG,
        items: [
          {
            ...STATIC_ECOSYSTEM_CATALOG.items[0],
            href: 'https://quire.judexlabs.com:8443/docs',
          },
        ],
      }),
    ).toBeNull();
    expect(
      validateEcosystemCatalog({
        ...STATIC_ECOSYSTEM_CATALOG,
        items: [{ ...STATIC_ECOSYSTEM_CATALOG.items[0], group: 'unknown' }],
      }),
    ).toBeNull();
  });

  it('resolves EN and ZH-CN ecosystem URLs accurately', () => {
    const quire = STATIC_ECOSYSTEM_CATALOG.items.find((item) => item.id === 'quire');
    const docket = STATIC_ECOSYSTEM_CATALOG.items.find((item) => item.id === 'docket');
    expect(quire).toBeDefined();
    expect(docket).toBeDefined();
    if (quire === undefined || docket === undefined) {
      throw new Error('Expected quire and docket items in static catalog.');
    }
    expect(resolveEcosystemHref(quire, 'en')).toBe('https://quire.judexlabs.com');
    expect(resolveEcosystemHref(quire, 'zh-cn')).toBe('https://quire.judexlabs.com/zh-cn');
    expect(resolveEcosystemHref(docket, 'zh-cn')).toBe('https://docket.judexlabs.com');
    expect(resolveOrgHomeHref(STATIC_ECOSYSTEM_CATALOG, 'en')).toBe('https://judexlabs.com');
    expect(resolveOrgHomeHref(STATIC_ECOSYSTEM_CATALOG, 'zh-cn')).toBe(
      'https://judexlabs.com/zh-cn',
    );
  });
});

describe('EcosystemSwitcher', () => {
  it('renders static fallback catalog in EN and marks current product', async () => {
    render(
      <QuireThemeProvider storage={createMemoryStorage()}>
        <EcosystemSwitcher currentProductId="quire" locale="en" catalogUrl={null} />
      </QuireThemeProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Quire — Products/i }));

    expect(await screen.findByText('Core Pipeline')).toBeTruthy();
    expect(screen.getByText('Craft & Foundation')).toBeTruthy();
    expect(screen.getByText('Ecosystem portal & charter')).toBeTruthy();
    expect(screen.getByText('In Dev')).toBeTruthy();

    const currentLink = screen.getByRole('link', { name: /Quire/i });
    expect(currentLink.getAttribute('aria-current')).toBe('page');
  });

  it('renders bilingual ZH-CN labels and locale-prefixed links', async () => {
    render(
      <QuireThemeProvider storage={createMemoryStorage()}>
        <EcosystemSwitcher currentProductId="quire" locale="zh-cn" catalogUrl={null} />
      </QuireThemeProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Quire — 产品/i }));

    expect(await screen.findByText('核心闭环')).toBeTruthy();
    expect(screen.getByText('工艺与基础设施')).toBeTruthy();
    expect(screen.getByText('生态门户与组织章程')).toBeTruthy();
    expect(screen.getByText('开发中')).toBeTruthy();

    const portalLink = screen.getByRole('link', { name: /Judex Labs/i });
    expect(portalLink.getAttribute('href')).toBe('https://judexlabs.com/zh-cn');
    const remandLink = screen.getByRole('link', { name: /Remand/i });
    expect(remandLink.getAttribute('href')).toBe('https://remand.judexlabs.com/zh-cn');
  });

  it('rejects malformed remote payload and updates cleanly on valid ecosystem.json', async () => {
    const storage = createMemoryStorage();
    const badFetchCalls: string[] = [];

    const { unmount } = render(
      <QuireThemeProvider storage={createMemoryStorage()}>
        <EcosystemSwitcher
          currentProductId="quire"
          locale="en"
          catalogUrl={ECOSYSTEM_CATALOG_URL}
          storage={storage}
          fetcher={async (url) => {
            badFetchCalls.push(url);
            return createJsonResponse({
              schemaVersion: 1,
              groups: STATIC_ECOSYSTEM_CATALOG.groups,
              items: [
                {
                  ...STATIC_ECOSYSTEM_CATALOG.items[0],
                  name: 'EvilSpoof',
                  href: 'https://evil.example/steal',
                },
              ],
            });
          }}
        />
      </QuireThemeProvider>,
    );

    await waitFor(() => {
      expect(badFetchCalls).toEqual([ECOSYSTEM_CATALOG_URL]);
    });

    fireEvent.click(screen.getByRole('button', { name: /Quire — Products/i }));
    expect(await screen.findByText('Docket')).toBeTruthy();
    expect(screen.queryByText('EvilSpoof')).toBeNull();
    unmount();

    const validRemote: EcosystemCatalog = {
      ...STATIC_ECOSYSTEM_CATALOG,
      items: STATIC_ECOSYSTEM_CATALOG.items.map((item) =>
        item.id === 'quire'
          ? {
              ...item,
              subtitle: {
                en: 'Updated remote subtitle',
                'zh-cn': '已更新的远端副标题',
              },
            }
          : item,
      ),
    };

    render(
      <QuireThemeProvider storage={createMemoryStorage()}>
        <EcosystemSwitcher
          currentProductId="quire"
          locale="en"
          catalogUrl={ECOSYSTEM_CATALOG_URL}
          storage={createMemoryStorage()}
          fetcher={async () => createJsonResponse(validRemote)}
        />
      </QuireThemeProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Quire — Products/i }));
    expect(await screen.findByText('Updated remote subtitle')).toBeTruthy();
  });
});

describe('HeaderBrand and Footer slots', () => {
  it('renders 06B mark, EcosystemSwitcher, and bilingual standardized footer links', () => {
    expect(JUDEX_THEME_SLOTS.HeaderBrand).toBe(HeaderBrand);
    expect(JUDEX_THEME_SLOTS.Footer).toBe(Footer);

    const zhConfig = makeSiteConfig('zh-cn');
    render(
      <QuireNavigationProvider pathname="/zh-cn/docs" base="/docs-site/">
        <QuireContextProvider config={zhConfig} locale="zh-cn">
          <QuireThemeProvider storage={createMemoryStorage()}>
            <HeaderBrand slotOptions={zhConfig.theme?.slotOptions ?? {}} />
            <Footer
              footer={zhConfig.theme?.footer ?? {}}
              slotOptions={zhConfig.theme?.slotOptions ?? {}}
            />
          </QuireThemeProvider>
        </QuireContextProvider>
      </QuireNavigationProvider>,
    );

    expect(document.querySelector('svg[viewBox="0 0 100 100"]')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Judex Labs' }).getAttribute('href')).toBe(
      '/docs-site/zh-cn',
    );
    expect(screen.getByRole('button', { name: /Quire — 产品/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /组织章程/i }).getAttribute('href')).toBe(
      'https://github.com/judexlabs/.github/blob/release/CHARTER.md',
    );
    expect(screen.getByRole('link', { name: /隐私政策/i }).getAttribute('href')).toBe(
      'https://judexlabs.com/zh-cn/privacy',
    );
    expect(screen.getByRole('link', { name: 'llms.txt' }).getAttribute('href')).toBe(
      '/docs-site/llms.txt',
    );
    expect(screen.getByRole('link', { name: /GitHub/i }).getAttribute('href')).toBe(
      'https://github.com/judexlabs/quire',
    );

    cleanup();
    const zhDefaultCharterConfig: QuireSiteConfig = {
      ...zhConfig,
      theme: {
        ...zhConfig.theme,
        slotOptions: {
          judex: {
            product: 'quire',
            repoUrl: 'https://github.com/judexlabs/quire',
          },
        },
      },
    };
    render(
      <QuireNavigationProvider pathname="/zh-cn/docs" base="/">
        <QuireContextProvider config={zhDefaultCharterConfig} locale="zh-cn">
          <QuireThemeProvider storage={createMemoryStorage()}>
            <Footer
              footer={zhDefaultCharterConfig.theme?.footer ?? {}}
              slotOptions={zhDefaultCharterConfig.theme?.slotOptions ?? {}}
            />
          </QuireThemeProvider>
        </QuireContextProvider>
      </QuireNavigationProvider>,
    );
    expect(screen.getByRole('link', { name: /组织章程/i }).getAttribute('href')).toBe(
      'https://github.com/judexlabs/.github/blob/release/CHARTER.zh-CN.md',
    );
  });

  it('renders /llms.txt as a plain base-prefixed anchor bypassing the injected router Link', () => {
    const routerLinkHrefs: string[] = [];
    function RouterLink({ href, children, ...rest }: QuireLinkProps) {
      routerLinkHrefs.push(href);
      return (
        <a href={href} data-router-link="true" {...rest}>
          {children}
        </a>
      );
    }

    const configWithExtraLink: QuireSiteConfig = {
      ...makeSiteConfig('en'),
      theme: {
        ...makeSiteConfig('en').theme,
        footer: {
          copyright: '© 2026 Judex Labs',
          links: [{ label: 'Guides', href: '/docs' }],
        },
      },
    };

    render(
      <QuireNavigationProvider Link={RouterLink} pathname="/docs-site/docs" base="/docs-site/">
        <QuireContextProvider config={configWithExtraLink} locale="en">
          <QuireThemeProvider storage={createMemoryStorage()}>
            <Footer
              footer={configWithExtraLink.theme?.footer ?? {}}
              slotOptions={configWithExtraLink.theme?.slotOptions ?? {}}
            />
          </QuireThemeProvider>
        </QuireContextProvider>
      </QuireNavigationProvider>,
    );

    const llmsLink = screen.getByRole('link', { name: 'llms.txt' });
    expect(llmsLink.getAttribute('href')).toBe('/docs-site/llms.txt');
    expect(llmsLink.getAttribute('data-router-link')).toBeNull();
    expect(routerLinkHrefs).not.toContain('/docs-site/llms.txt');

    const guidesLink = screen.getByRole('link', { name: 'Guides' });
    expect(guidesLink.getAttribute('href')).toBe('/docs-site/docs');
    expect(guidesLink.getAttribute('data-router-link')).toBe('true');
  });
});

describe('judexPreset and hygiene checks', () => {
  it('returns a QuirePlugin wiring slotOptions, themeSlots, tailwindSources, security headers, and checks', async () => {
    const dir = await makeTempDir();
    const outDir = path.join(dir, 'dist');
    await mkdir(outDir, { recursive: true });

    const plugin = judexPreset({
      product: 'quire',
      repoUrl: 'https://github.com/judexlabs/quire',
    });

    expect(plugin.name).toBe('@judexlabs/quire-preset-judex');
    expect(typeof plugin.themeSlots).toBe('string');
    expect(existsSync(plugin.themeSlots ?? '')).toBe(true);
    expect(plugin.tailwindSources?.length).toBeGreaterThan(0);
    expect(existsSync(plugin.tailwindSources?.[0] ?? '')).toBe(true);
    expect(plugin.checks?.length).toBe(1);

    const resolved: ResolvedQuireConfig = await resolveQuireConfig(
      {
        site: { title: 'Quire', url: 'https://quire.judexlabs.com' },
        plugins: [plugin],
      },
      dir,
    );

    expect(resolved.server.securityHeaders).toBe(true);
    expect(resolved.theme.slotOptions['judex']).toEqual({
      product: 'quire',
      repoUrl: 'https://github.com/judexlabs/quire',
      orgHomeUrl: 'https://judexlabs.com',
    });

    await plugin.afterBuild?.({ rootDir: dir, outDir, config: resolved });
    const headersPath = path.join(outDir, '_headers');
    expect(existsSync(headersPath)).toBe(true);
    const headersText = await readFile(headersPath, 'utf8');
    expect(headersText).toContain('X-Content-Type-Options: nosniff');
    expect(headersText).toContain('Referrer-Policy: strict-origin-when-cross-origin');
    expect(headersText).toContain('X-Frame-Options: DENY');

    await writeFile(headersPath, '/*\n  X-Custom: keep\n', 'utf8');
    await plugin.afterBuild?.({ rootDir: dir, outDir, config: resolved });
    expect(await readFile(headersPath, 'utf8')).toBe('/*\n  X-Custom: keep\n');
  });

  it('flags private repos, internal domains, pairing files/tokens, env files, and machine paths while allowing filename mentions in docs', async () => {
    const dir = await makeTempDir();
    await mkdir(path.join(dir, '.superpowers', 'nested'), { recursive: true });
    await writeFile(path.join(dir, '.superpowers', 'nested', 'notes.md'), 'internal\n', 'utf8');
    await writeFile(path.join(dir, '.env'), 'SECRET=1\n', 'utf8');
    const pairingFileName = ['mcp-bridge', 'json'].join('.');
    await writeFile(path.join(dir, pairingFileName), '{}\n', 'utf8');
    const leakedLines = [
      `const repo = "https://github.com/judexlabs/${['inquest', 'private'].join('-')}";`,
      `const admin = "https://${['curia', 'judexlabs', 'com'].join('.')}";`,
      `const dep = "${['file:', '../', 'sibling'].join('')}";`,
      `const ${['pairing', 'token'].join('_')} = "${['abcd1234', 'efgh5678'].join('')}";`,
      `const abs = "${['/', 'Users', '/', 'developer', '/work'].join('')}";`,
    ];
    await writeFile(path.join(dir, 'leak.txt'), leakedLines.join('\n'), 'utf8');

    const resolved = await resolveQuireConfig({ site: { title: 'Test' }, docs: { dir: '.' } }, dir);
    const ctx: QuireCheckContext = {
      rootDir: dir,
      outDir: path.join(dir, 'dist'),
      config: resolved,
      phase: 'source',
    };

    const diagnostics = await runJudexHygieneChecks(ctx);
    const codes = new Set(diagnostics.map((item) => item.message));
    expect(diagnostics.filter((item) => item.file?.startsWith('.superpowers'))).toHaveLength(1);
    expect(diagnostics.length).toBeGreaterThanOrEqual(7);
    expect([...codes].some((m) => m.includes('.env'))).toBe(true);
    expect([...codes].some((m) => m.toLowerCase().includes('private'))).toBe(true);
    expect([...codes].some((m) => m.toLowerCase().includes('internal'))).toBe(true);
    expect([...codes].some((m) => m.toLowerCase().includes('pairing credential file'))).toBe(true);
    expect([...codes].some((m) => m.toLowerCase().includes('pairing token literal'))).toBe(true);
    expect([...codes].some((m) => m.toLowerCase().includes('home path'))).toBe(true);
    expect([...codes].some((m) => m.toLowerCase().includes('file:../'))).toBe(true);

    const cleanDir = await makeTempDir();
    await writeFile(
      path.join(cleanDir, 'index.md'),
      `# Hello\nPublic docs explaining \`~/.inquest/${pairingFileName}\`.\n`,
      'utf8',
    );
    await writeFile(path.join(cleanDir, '.env.example'), 'EXAMPLE=1\n', 'utf8');
    const cleanResolved = await resolveQuireConfig({ site: { title: 'Clean' } }, cleanDir);
    const cleanDiagnostics = await runJudexHygieneChecks({
      rootDir: cleanDir,
      outDir: path.join(cleanDir, 'dist'),
      config: cleanResolved,
      phase: 'source',
    });
    expect(cleanDiagnostics).toEqual([]);
  });
});
