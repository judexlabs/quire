import type { z } from 'zod';
import type {
  FooterConfig,
  HeadTag,
  LocaleConfig,
  NavItem,
  PortalLink,
  RedirectRule,
} from './types-common.ts';
import type { EditLinkConfig, LocalizedText, QuireUiMessages } from './types-i18n.ts';
import type { MarkdownComponentRenderer, SidebarGroup } from './types-content.ts';
import type { MdxPluggable, QuireDataSource } from './types-diagnostics.ts';
import type { QuireBuildContext, QuireCheckHook } from './types-hooks.ts';

export interface QuireAdapter {
  readonly name: string;
  readonly vitePlugins?: () => readonly unknown[] | Promise<readonly unknown[]>;
  readonly nitroPreset?: string;
  readonly workerEntry?: string;
  readonly staticOutDir?: string;
  readonly checks?: readonly QuireCheckHook[];
  readonly afterBuild?: (context: QuireBuildContext) => void | Promise<void>;
}

export interface QuireConfig {
  readonly site: {
    readonly title: string;
    readonly description?: string;
    readonly url?: string;
    readonly base?: string;
    readonly trailingSlash?: 'never' | 'always';
    readonly head?: readonly HeadTag[];
  };
  readonly output?: 'static' | 'server';
  readonly adapter?: QuireAdapter;
  readonly i18n?: {
    readonly defaultLocale: string;
    readonly locales: Readonly<Record<string, LocaleConfig>>;
  };
  readonly docs?: {
    readonly dir?: string;
    readonly basePath?: string;
    readonly sidebar?: 'auto' | readonly SidebarGroup[];
    readonly frontmatterSchema?: z.ZodType;
    readonly editLink?: EditLinkConfig;
  };
  readonly pages?: {
    readonly dir?: string;
  };
  readonly mdx?: {
    readonly remarkPlugins?: readonly MdxPluggable[];
    readonly rehypePlugins?: readonly MdxPluggable[];
    readonly shikiLanguages?: readonly string[];
    readonly components?: string;
    readonly markdownRenderers?: Readonly<Record<string, MarkdownComponentRenderer>>;
  };
  readonly theme?: {
    readonly css?: string;
    readonly fonts?: boolean;
    readonly nav?: readonly NavItem[];
    readonly footer?: FooterConfig;
    readonly slots?: string;
    readonly slotOptions?: Readonly<Record<string, unknown>>;
    readonly components?: string;
    readonly defaultColorMode?: 'system' | 'light' | 'dark';
  };
  readonly ai?: {
    readonly llmsTxt?: boolean;
    readonly llmsFullTxt?: boolean;
    readonly markdownMirrors?: boolean;
    readonly perLocaleLlms?: boolean;
    readonly summary?: string;
    readonly portalLinks?: readonly PortalLink[];
  };
  readonly search?: {
    readonly provider?: 'pagefind' | 'none';
  };
  readonly seo?: {
    readonly sitemap?: boolean;
    readonly robots?: boolean;
    readonly ogImage?: string;
    readonly ogImageAlt?: LocalizedText;
    readonly ogSiteName?: LocalizedText;
    readonly twitterCard?: 'summary' | 'summary_large_image';
    readonly jsonLd?: readonly Readonly<Record<string, unknown>>[];
  };
  readonly server?: {
    readonly apiDir?: string;
    readonly markdownNegotiation?: boolean;
    readonly mcp?: boolean | { readonly path?: string };
    readonly securityHeaders?: boolean;
    readonly redirects?: readonly RedirectRule[];
  };
  readonly data?: QuireDataSource;
  readonly plugins?: readonly QuirePlugin[];
  readonly vite?: Readonly<Record<string, unknown>>;
}

export type QuireConfigPatch = Partial<Omit<QuireConfig, 'site' | 'plugins'>> & {
  readonly site?: Partial<QuireConfig['site']>;
};

export interface QuirePlugin {
  readonly name: string;
  readonly config?:
    | QuireConfigPatch
    | ((config: QuireConfigPatch) => QuireConfigPatch | Promise<QuireConfigPatch>);
  readonly remarkPlugins?: readonly MdxPluggable[];
  readonly rehypePlugins?: readonly MdxPluggable[];
  readonly vitePlugins?: readonly unknown[];
  readonly themeSlots?: string;
  readonly mdxComponents?: string;
  readonly markdownRenderers?: Readonly<Record<string, MarkdownComponentRenderer>>;
  readonly tailwindSources?: readonly string[];
  readonly data?: QuireDataSource;
  readonly afterBuild?: (context: QuireBuildContext) => void | Promise<void>;
  readonly checks?: readonly QuireCheckHook[];
}

export interface ResolvedLocaleConfig {
  readonly code: string;
  readonly label: string;
  readonly lang: string;
  readonly dir?: string;
  readonly direction: 'ltr' | 'rtl';
  readonly description?: string;
  readonly messages?: QuireUiMessages;
}

export interface ResolvedQuireConfig {
  readonly rootDir: string;
  readonly site: {
    readonly title: string;
    readonly description: string;
    readonly url?: string;
    readonly base: string;
    readonly trailingSlash: 'never' | 'always';
    readonly head: readonly HeadTag[];
  };
  readonly output: 'static' | 'server';
  readonly adapter?: QuireAdapter;
  readonly i18n?: {
    readonly defaultLocale: string;
    readonly locales: Readonly<Record<string, ResolvedLocaleConfig>>;
  };
  readonly docs: {
    readonly dir: string;
    readonly basePath: string;
    readonly sidebar: 'auto' | readonly SidebarGroup[];
    readonly frontmatterSchema?: z.ZodType;
    readonly editLink?: EditLinkConfig;
  };
  readonly pages: {
    readonly dir: string;
  };
  readonly mdx: {
    readonly remarkPlugins: readonly MdxPluggable[];
    readonly rehypePlugins: readonly MdxPluggable[];
    readonly shikiLanguages: readonly string[];
    readonly components?: string;
    readonly componentModules: readonly string[];
    readonly markdownRenderers: Readonly<Record<string, MarkdownComponentRenderer>>;
  };
  readonly theme: {
    readonly css?: string;
    readonly fonts: boolean;
    readonly nav: readonly NavItem[];
    readonly footer: FooterConfig;
    readonly slots?: string;
    readonly slotModules: readonly string[];
    readonly slotOptions: Readonly<Record<string, unknown>>;
    readonly components?: string;
    readonly defaultColorMode: 'system' | 'light' | 'dark';
  };
  readonly ai: {
    readonly llmsTxt: boolean;
    readonly llmsFullTxt: boolean;
    readonly markdownMirrors: boolean;
    readonly perLocaleLlms: boolean;
    readonly summary?: string;
    readonly portalLinks: readonly PortalLink[];
  };
  readonly search: {
    readonly provider: 'pagefind' | 'none';
  };
  readonly seo: {
    readonly sitemap: boolean;
    readonly robots: boolean;
    readonly ogImage?: string;
    readonly ogImageAlt?: LocalizedText;
    readonly ogSiteName?: LocalizedText;
    readonly twitterCard?: 'summary' | 'summary_large_image';
    readonly jsonLd: readonly Readonly<Record<string, unknown>>[];
  };
  readonly server: {
    readonly apiDir: string;
    readonly markdownNegotiation: boolean;
    readonly mcp: {
      readonly enabled: boolean;
      readonly path: string;
    };
    readonly securityHeaders: boolean;
    readonly redirects: readonly RedirectRule[];
  };
  readonly data: Readonly<Record<string, unknown>>;
  readonly plugins: readonly QuirePlugin[];
  readonly tailwindSources: readonly string[];
  readonly vitePlugins: readonly unknown[];
  readonly vite: Readonly<Record<string, unknown>>;
  readonly afterBuildHooks: readonly ((context: QuireBuildContext) => void | Promise<void>)[];
  readonly checkHooks: readonly QuireCheckHook[];
}
