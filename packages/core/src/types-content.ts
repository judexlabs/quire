import type { HeadTag } from './types-common.ts';

export interface SidebarItem {
  readonly title: string;
  readonly slug?: string;
  readonly href?: string;
  readonly badge?: string;
  readonly items?: readonly SidebarItem[];
}

export interface SidebarGroup {
  readonly title: string;
  readonly collapsed?: boolean;
  readonly items: readonly SidebarItem[];
}

export interface PageMeta {
  readonly title: string;
  readonly description?: string;
  readonly layout?: 'page' | 'docs' | 'bare';
  readonly locales?: readonly string[];
  readonly head?: readonly HeadTag[];
  readonly noindex?: boolean;
}

export interface QuireApiContext {
  readonly params: Readonly<Record<string, string>>;
  readonly env?: Readonly<Record<string, unknown>>;
  readonly waitUntil?: (promise: Promise<unknown>) => void;
  readonly platform?: string;
}

export interface MarkdownRendererContext {
  readonly data: Readonly<Record<string, unknown>>;
  readonly locale: string;
  readonly slug: string;
  readonly frontmatter: Readonly<Record<string, unknown>>;
}

export type MarkdownComponentRenderer = (
  props: Readonly<Record<string, unknown>>,
  childrenMarkdown: string,
  context: MarkdownRendererContext,
) => string;
