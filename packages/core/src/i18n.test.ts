import { describe, expect, it } from 'vite-plus/test';
import {
  resolveLocaleDir,
  resolveQuireConfig,
  toLocalizedPath,
  toMarkdownMirrorPath,
} from './index.ts';

describe('resolveLocaleDir', () => {
  it('returns docs dir directly for single-locale sites', async () => {
    const config = await resolveQuireConfig({ site: { title: 'Single' } }, 'quire-single');
    expect(resolveLocaleDir(config, 'en')).toBe('docs');
  });

  it('maps i18n locales to docs/<locale> by default and respects dir override', async () => {
    const config = await resolveQuireConfig(
      {
        site: { title: 'Bilingual' },
        i18n: {
          defaultLocale: 'en',
          locales: {
            en: { label: 'English' },
            'zh-cn': { label: '简体中文' },
          },
        },
      },
      'quire-i18n',
    );

    expect(resolveLocaleDir(config, 'en')).toBe('docs/en');
    expect(resolveLocaleDir(config, 'zh-cn')).toBe('docs/zh-cn');

    const rootOverrideConfig = await resolveQuireConfig(
      {
        site: { title: 'Override' },
        i18n: {
          defaultLocale: 'en',
          locales: {
            en: { label: 'English', dir: '.' },
            'zh-cn': { label: '简体中文', dir: 'chinese' },
          },
        },
      },
      'quire-i18n-override',
    );

    expect(resolveLocaleDir(rootOverrideConfig, 'en')).toBe('docs');
    expect(resolveLocaleDir(rootOverrideConfig, 'zh-cn')).toBe('docs/chinese');
  });

  it('throws QUIRE-CFG-005 for an undeclared locale', async () => {
    const config = await resolveQuireConfig(
      {
        site: { title: 'Bilingual' },
        i18n: {
          defaultLocale: 'en',
          locales: { en: { label: 'English' } },
        },
      },
      'quire-i18n-err',
    );

    expect(() => resolveLocaleDir(config, 'ja')).toThrow(/QUIRE-CFG-005/);
    expect(() => resolveLocaleDir(config, 'toString')).toThrow(/QUIRE-CFG-005/);
    expect(() => resolveLocaleDir(config, 'constructor')).toThrow(/QUIRE-CFG-005/);
  });

  it('rejects traversal and absolute paths in locales[code].dir with QUIRE-CFG-003', async () => {
    const winAbs = ['C:', 'Windows'].join('\\');
    const badDirs = ['../outside', 'zh/../../outside', '..\\outside', '/etc', winAbs];
    for (const dir of badDirs) {
      const config = await resolveQuireConfig(
        {
          site: { title: 'Traversal' },
          i18n: {
            defaultLocale: 'en',
            locales: { en: { label: 'English', dir } },
          },
        },
        'quire-i18n-traversal',
      );
      expect(() => resolveLocaleDir(config, 'en')).toThrow(/QUIRE-CFG-003/);
    }
  });
});

describe('toLocalizedPath', () => {
  it('switches between default and non-default locales idempotently', async () => {
    const config = await resolveQuireConfig(
      {
        site: { title: 'Bilingual' },
        i18n: {
          defaultLocale: 'en',
          locales: {
            en: { label: 'English' },
            'zh-cn': { label: '简体中文' },
          },
        },
      },
      'quire-loc-path',
    );

    expect(toLocalizedPath('/', 'en', config)).toBe('/');
    expect(toLocalizedPath('/', 'zh-cn', config)).toBe('/zh-cn');
    expect(toLocalizedPath('/docs/guide', 'zh-cn', config)).toBe('/zh-cn/docs/guide');
    expect(toLocalizedPath('/zh-cn/docs/guide', 'en', config)).toBe('/docs/guide');
    expect(toLocalizedPath('/zh-cn/docs/guide', 'zh-cn', config)).toBe('/zh-cn/docs/guide');
    expect(toLocalizedPath('/docs/guide#install', 'zh-cn', config)).toBe(
      '/zh-cn/docs/guide#install',
    );
  });

  it('respects trailingSlash: always', async () => {
    const config = await resolveQuireConfig(
      {
        site: { title: 'Slash', trailingSlash: 'always' },
        i18n: {
          defaultLocale: 'en',
          locales: {
            en: { label: 'English' },
            'zh-cn': { label: '简体中文' },
          },
        },
      },
      'quire-slash',
    );

    expect(toLocalizedPath('/docs/guide', 'zh-cn', config)).toBe('/zh-cn/docs/guide/');
    expect(toLocalizedPath('/', 'zh-cn', config)).toBe('/zh-cn/');
  });
});

describe('toMarkdownMirrorPath', () => {
  it('maps root, docs index, trailing-slash, and leaf routes deterministically', () => {
    expect(toMarkdownMirrorPath('/')).toBe('/index.md');
    expect(toMarkdownMirrorPath('/docs')).toBe('/docs/index.md');
    expect(toMarkdownMirrorPath('/zh-cn/docs')).toBe('/zh-cn/docs/index.md');
    expect(toMarkdownMirrorPath('/docs/quick-start')).toBe('/docs/quick-start.md');
    expect(toMarkdownMirrorPath('/docs/rules/')).toBe('/docs/rules/index.md');
    expect(toMarkdownMirrorPath('/docs/quick-start#usage')).toBe('/docs/quick-start.md');
  });
});
