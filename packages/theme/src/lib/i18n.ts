import type { LocalizedText, QuireUiMessages } from '@judexlabs/quire-core';

export const DEFAULT_UI_MESSAGES_EN: Required<QuireUiMessages> = {
  skipToContent: 'Skip to content',
  search: 'Search',
  searchDocs: 'Search documentation',
  searchPlaceholder: 'Search guides and components...',
  searchEmptyPrompt: 'Type to search documentation.',
  searchLoading: 'Searching...',
  searchNoResults: 'No matching documents found.',
  searchUnavailable: 'Search is currently unavailable.',
  searchClose: 'Close search',
  searchNavigateHint: 'Navigate',
  searchSelectHint: 'Select',
  searchCloseHint: 'Close',
  navMenu: 'Navigation menu',
  primaryNav: 'Primary navigation',
  switchLanguage: 'Switch language',
  language: 'Language',
  switchTheme: 'Switch theme',
  theme: 'Theme',
  themeLight: 'Light',
  themeDark: 'Dark',
  themeSystem: 'System',
  docsLabel: 'Docs',
  breadcrumb: 'Breadcrumb',
  openNavigation: 'Open navigation',
  closeNavigation: 'Close navigation',
  sidebarTitle: 'Documentation navigation',
  tocTitle: 'On this page',
  paginationNav: 'Documentation pagination',
  previous: 'Previous',
  next: 'Next',
  editOnGitHub: 'Edit this page on GitHub',
  copyCode: 'Copy code',
  copied: 'Copied',
  copyFailed: 'Copy failed',
  notFoundTitle: 'Page not found',
  notFoundBody: 'No document matched',
  returnHome: 'Return home',
};

export const DEFAULT_UI_MESSAGES_ZH_CN: Required<QuireUiMessages> = {
  skipToContent: '跳至正文',
  search: '搜索',
  searchDocs: '搜索文档',
  searchPlaceholder: '搜索文档与指南...',
  searchEmptyPrompt: '输入关键词以搜索文档。',
  searchLoading: '搜索中...',
  searchNoResults: '未找到匹配的文档。',
  searchUnavailable: '搜索服务当前不可用。',
  searchClose: '关闭搜索',
  searchNavigateHint: '切换',
  searchSelectHint: '打开',
  searchCloseHint: '关闭',
  navMenu: '导航菜单',
  primaryNav: '主导航',
  switchLanguage: '切换语言',
  language: '语言',
  switchTheme: '切换主题',
  theme: '主题',
  themeLight: '浅色',
  themeDark: '深色',
  themeSystem: '跟随系统',
  docsLabel: '文档',
  breadcrumb: '面包屑导航',
  openNavigation: '打开导航',
  closeNavigation: '关闭导航',
  sidebarTitle: '文档导航',
  tocTitle: '本页目录',
  paginationNav: '文档分页',
  previous: '上一页',
  next: '下一页',
  editOnGitHub: '在 GitHub 上编辑此页',
  copyCode: '复制代码',
  copied: '已复制',
  copyFailed: '复制失败',
  notFoundTitle: '页面未找到',
  notFoundBody: '未找到匹配的页面',
  returnHome: '返回首页',
};

/**
 * Resolves a string or locale-keyed text map with fallback to `defaultLocale`
 * and then the first declared entry.
 */
export function resolveLocalizedText(
  value: LocalizedText | undefined,
  localeCode: string,
  defaultLocale = 'en',
): string {
  if (value === undefined) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (Object.hasOwn(value, localeCode) && value[localeCode] !== undefined) {
    return value[localeCode];
  }
  if (Object.hasOwn(value, defaultLocale) && value[defaultLocale] !== undefined) {
    return value[defaultLocale];
  }
  const first = Object.values(value)[0];
  return first ?? '';
}

/**
 * Returns complete localized UI chrome messages for a locale with optional overrides.
 */
export function resolveUiMessages(
  localeCode: string,
  overrides?: QuireUiMessages,
): Required<QuireUiMessages> {
  const base = localeCode.toLowerCase().startsWith('zh')
    ? DEFAULT_UI_MESSAGES_ZH_CN
    : DEFAULT_UI_MESSAGES_EN;
  if (overrides === undefined) {
    return base;
  }
  const merged = { ...base };
  for (const [key, value] of Object.entries(overrides) as [
    keyof QuireUiMessages,
    string | undefined,
  ][]) {
    if (value !== undefined) {
      merged[key] = value;
    }
  }
  return merged;
}
