import { z } from 'zod';
import type {
  MarkdownComponentRenderer,
  MdxPluggable,
  QuireAdapter,
  QuireDataSource,
  SidebarItem,
} from './types.ts';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isZodSchema(value: unknown): value is z.ZodType {
  return isRecord(value) && typeof value['safeParse'] === 'function';
}

function isMdxPluggable(value: unknown): value is MdxPluggable {
  if (typeof value === 'string' || typeof value === 'function') {
    return true;
  }
  if (!Array.isArray(value) || value.length === 0) {
    return false;
  }
  const head: unknown = value[0];
  return typeof head === 'string' || typeof head === 'function';
}

function isQuireAdapter(value: unknown): value is QuireAdapter {
  return isRecord(value) && typeof value['name'] === 'string' && value['name'].length > 0;
}

const localizedTextSchema = z.union([
  z.string().min(1),
  z
    .record(z.string().min(1), z.string().min(1))
    .refine((record) => Object.keys(record).length > 0, {
      message: 'Localized text map must not be empty',
    }),
]);

const jsonLdEntrySchema = z.custom<Readonly<Record<string, unknown>>>(isRecord);

const editLinkSchema = z.object({
  pattern: z.string().min(1),
  label: localizedTextSchema.optional(),
});

const headTagSchema = z.object({
  tag: z.string().min(1),
  attrs: z.record(z.string(), z.union([z.string(), z.boolean()])).optional(),
  children: z.string().optional(),
});

const navItemSchema = z.object({
  label: localizedTextSchema,
  href: z.string().min(1),
  external: z.boolean().optional(),
  match: z.enum(['exact', 'prefix']).optional(),
  localize: z.boolean().optional(),
});

const footerLinkSchema = z.object({
  label: localizedTextSchema,
  href: z.string().min(1),
  external: z.boolean().optional(),
});

const footerConfigSchema = z.object({
  copyright: localizedTextSchema.optional(),
  columns: z
    .array(
      z.object({
        heading: localizedTextSchema,
        links: z.array(footerLinkSchema),
      }),
    )
    .optional(),
  links: z.array(footerLinkSchema).optional(),
  note: localizedTextSchema.optional(),
});

const portalLinkSchema = z.object({
  title: z.string().min(1),
  url: z.string().min(1),
  description: z.string().optional(),
});

const redirectRuleSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  status: z.union([z.literal(301), z.literal(302), z.literal(307), z.literal(308)]).optional(),
});

const localeConfigSchema = z.object({
  label: z.string().min(1),
  lang: z.string().min(1).optional(),
  dir: z.string().min(1).optional(),
  direction: z.enum(['ltr', 'rtl']).optional(),
  description: z.string().optional(),
  messages: z.record(z.string(), z.string()).optional(),
});

const sidebarItemSchema: z.ZodType<SidebarItem> = z.lazy(() =>
  z.object({
    title: localizedTextSchema,
    slug: z.string().min(1).optional(),
    href: z.string().min(1).optional(),
    badge: z.string().optional(),
    items: z.array(sidebarItemSchema).optional(),
  }),
);

const sidebarGroupSchema = z.object({
  title: localizedTextSchema,
  collapsed: z.boolean().optional(),
  items: z.array(sidebarItemSchema),
});

export const quireConfigSchema = z.object({
  site: z.object({
    title: z.string().min(1),
    description: z.string().optional(),
    url: z.string().min(1).optional(),
    base: z.string().optional(),
    trailingSlash: z.enum(['never', 'always']).optional(),
    head: z.array(headTagSchema).optional(),
  }),
  output: z.enum(['static', 'server']).optional(),
  adapter: z.custom<QuireAdapter>(isQuireAdapter).optional(),
  i18n: z
    .object({
      defaultLocale: z.string().min(1),
      locales: z
        .record(z.string().min(1), localeConfigSchema)
        .refine((record) => Object.keys(record).length > 0, {
          message: 'i18n.locales must define at least one locale',
        }),
    })
    .optional(),
  docs: z
    .object({
      dir: z.string().min(1).optional(),
      basePath: z.string().optional(),
      sidebar: z.union([z.literal('auto'), z.array(sidebarGroupSchema)]).optional(),
      frontmatterSchema: z.custom<z.ZodType>(isZodSchema).optional(),
      editLink: editLinkSchema.optional(),
    })
    .optional(),
  pages: z
    .object({
      dir: z.string().min(1).optional(),
    })
    .optional(),
  mdx: z
    .object({
      remarkPlugins: z.array(z.custom<MdxPluggable>(isMdxPluggable)).optional(),
      rehypePlugins: z.array(z.custom<MdxPluggable>(isMdxPluggable)).optional(),
      shikiLanguages: z.array(z.string().min(1)).optional(),
      components: z.string().min(1).optional(),
      markdownRenderers: z
        .record(
          z.string(),
          z.custom<MarkdownComponentRenderer>((value) => typeof value === 'function'),
        )
        .optional(),
    })
    .optional(),
  theme: z
    .object({
      css: z.string().min(1).optional(),
      fonts: z.boolean().optional(),
      nav: z.array(navItemSchema).optional(),
      footer: footerConfigSchema.optional(),
      slots: z.string().min(1).optional(),
      slotOptions: z.record(z.string(), z.unknown()).optional(),
      components: z.string().min(1).optional(),
      defaultColorMode: z.enum(['system', 'light', 'dark']).optional(),
    })
    .optional(),
  ai: z
    .object({
      llmsTxt: z.boolean().optional(),
      llmsFullTxt: z.boolean().optional(),
      markdownMirrors: z.boolean().optional(),
      perLocaleLlms: z.boolean().optional(),
      summary: z.string().optional(),
      portalLinks: z.array(portalLinkSchema).optional(),
    })
    .optional(),
  search: z
    .object({
      provider: z.enum(['pagefind', 'none']).optional(),
    })
    .optional(),
  seo: z
    .object({
      sitemap: z.boolean().optional(),
      robots: z.boolean().optional(),
      ogImage: z.string().min(1).optional(),
      ogImageAlt: localizedTextSchema.optional(),
      ogSiteName: localizedTextSchema.optional(),
      twitterCard: z.enum(['summary', 'summary_large_image']).optional(),
      jsonLd: z.array(jsonLdEntrySchema).optional(),
    })
    .optional(),
  server: z
    .object({
      apiDir: z.string().min(1).optional(),
      markdownNegotiation: z.boolean().optional(),
      mcp: z.union([z.boolean(), z.object({ path: z.string().min(1).optional() })]).optional(),
      securityHeaders: z.boolean().optional(),
      redirects: z.array(redirectRuleSchema).optional(),
    })
    .optional(),
  data: z
    .custom<QuireDataSource>((value) => typeof value === 'function' || isRecord(value))
    .optional(),
  plugins: z.array(z.custom<Record<string, unknown>>(isRecord)).optional(),
  vite: z.record(z.string(), z.unknown()).optional(),
});
