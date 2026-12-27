import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { collectPluginContributions, mergeConfigPatch } from './plugin.ts';
import type {
  CheckDiagnostic,
  MarkdownComponentRenderer,
  MdxPluggable,
  QuireAdapter,
  QuireConfig,
  QuireConfigPatch,
  QuireDataSource,
  ResolveQuireConfigOptions,
  ResolvedLocaleConfig,
  ResolvedQuireConfig,
  SidebarItem,
} from './types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isZodSchema(value: unknown): value is z.ZodType {
  return isRecord(value) && typeof value.safeParse === 'function';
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
  return isRecord(value) && typeof value.name === 'string' && value.name.length > 0;
}

const headTagSchema = z.object({
  tag: z.string().min(1),
  attrs: z.record(z.string(), z.union([z.string(), z.boolean()])).optional(),
  children: z.string().optional(),
});

const navItemSchema = z.object({
  label: z.string().min(1),
  href: z.string().min(1),
  external: z.boolean().optional(),
  match: z.enum(['exact', 'prefix']).optional(),
});

const footerLinkSchema = z.object({
  label: z.string().min(1),
  href: z.string().min(1),
  external: z.boolean().optional(),
});

const footerConfigSchema = z.object({
  copyright: z.string().optional(),
  columns: z
    .array(
      z.object({
        heading: z.string().min(1),
        links: z.array(footerLinkSchema),
      }),
    )
    .optional(),
  links: z.array(footerLinkSchema).optional(),
  note: z.string().optional(),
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
});

const sidebarItemSchema: z.ZodType<SidebarItem> = z.lazy(() =>
  z.object({
    title: z.string().min(1),
    slug: z.string().min(1).optional(),
    href: z.string().min(1).optional(),
    badge: z.string().optional(),
    items: z.array(sidebarItemSchema).optional(),
  }),
);

const sidebarGroupSchema = z.object({
  title: z.string().min(1),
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

export class QuireConfigError extends Error {
  readonly code: string;
  readonly diagnostic: CheckDiagnostic;

  constructor(code: string, message: string, hint?: string) {
    super(`[${code}] ${message}`);
    this.name = 'QuireConfigError';
    this.code = code;
    this.diagnostic = {
      code,
      severity: 'error',
      message,
      ...(hint !== undefined ? { hint } : {}),
    };
  }
}

export function defineConfig(config: QuireConfig): QuireConfig {
  return config;
}

function normalizeRelativeDir(dir: string, fieldName: string): string {
  const posix = dir.replace(/\\/g, '/');
  if (
    path.isAbsolute(dir) ||
    /^[A-Za-z]:[\\/]/.test(dir) ||
    posix.startsWith('/') ||
    posix.split('/').includes('..')
  ) {
    throw new QuireConfigError(
      'QUIRE-CFG-003',
      `${fieldName} must be a relative directory inside the project without ".." traversal (received "${dir}").`,
    );
  }
  const normalized = posix.replace(/^\.\//, '').replace(/\/+$/, '');
  return normalized.length === 0 ? '.' : normalized;
}

function normalizeBase(base: string | undefined): string {
  if (!base || base.trim() === '' || base.trim() === '/') {
    return '/';
  }
  const trimmed = base.trim().replace(/^\/+/, '').replace(/\/+$/, '');
  return `/${trimmed}/`;
}

function normalizeBasePath(basePath: string): string {
  const trimmed = basePath.trim();
  if (trimmed === '' || trimmed === '/') {
    return '/';
  }
  return `/${trimmed.replace(/^\/+/, '').replace(/\/+$/, '')}`;
}

async function inferSiteTitle(rootDir: string): Promise<string> {
  const packageJsonPath = path.join(rootDir, 'package.json');
  try {
    const rawText = await readFile(packageJsonPath, 'utf8');
    const parsed: unknown = JSON.parse(rawText);
    if (isRecord(parsed) && typeof parsed.name === 'string' && parsed.name.trim().length > 0) {
      return parsed.name.trim();
    }
  } catch (error) {
    if (!(
      error instanceof Error &&
      'code' in error &&
      (error as NodeJS.ErrnoException).code === 'ENOENT'
    )) {
      throw new QuireConfigError(
        'QUIRE-CFG-003',
        `Failed to parse ${packageJsonPath}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  const basename = path.basename(path.resolve(rootDir));
  return basename.length > 0 ? basename : 'Quire Site';
}

async function resolveDataSources(
  sources: readonly QuireDataSource[],
): Promise<Record<string, unknown>> {
  const merged: Record<string, unknown> = {};
  for (const source of sources) {
    const resolved = typeof source === 'function' ? await source() : source;
    Object.assign(merged, resolved);
  }
  return merged;
}

function buildUserPatch(raw: QuireConfig | undefined): QuireConfigPatch {
  if (!raw) {
    return {};
  }
  const { plugins: _plugins, ...rest } = raw;
  return rest;
}

function resolveLocales(i18n: NonNullable<QuireConfig['i18n']>): {
  defaultLocale: string;
  locales: Record<string, ResolvedLocaleConfig>;
} {
  if (!Object.hasOwn(i18n.locales, i18n.defaultLocale)) {
    throw new QuireConfigError(
      'QUIRE-CFG-004',
      `i18n.defaultLocale "${i18n.defaultLocale}" is not declared in i18n.locales.`,
      `Add "${i18n.defaultLocale}" to i18n.locales or update defaultLocale.`,
    );
  }
  const locales: Record<string, ResolvedLocaleConfig> = {};
  for (const [code, entry] of Object.entries(i18n.locales)) {
    locales[code] = {
      code,
      label: entry.label,
      lang: entry.lang ?? code,
      direction: entry.direction ?? 'ltr',
      ...(entry.dir !== undefined ? { dir: entry.dir } : {}),
      ...(entry.description !== undefined ? { description: entry.description } : {}),
    };
  }
  return { defaultLocale: i18n.defaultLocale, locales };
}

/**
 * Resolves, merges plugins, validates with Zod v4, and applies L0 defaults to a Quire config.
 */
export async function resolveQuireConfig(
  raw: QuireConfig | undefined,
  rootDir: string,
  options?: ResolveQuireConfigOptions,
): Promise<ResolvedQuireConfig> {
  const plugins = raw?.plugins ?? [];
  const contributions = await collectPluginContributions(plugins);
  const userPatch = buildUserPatch(raw);
  const merged = mergeConfigPatch(contributions.configPatch, userPatch);
  const resolvedTitle = merged.site?.title ?? (await inferSiteTitle(rootDir));

  const candidate = {
    ...merged,
    site: {
      ...merged.site,
      title: resolvedTitle,
    },
    ...(raw?.plugins ? { plugins: raw.plugins } : {}),
  };

  const parsedResult = quireConfigSchema.safeParse(candidate);
  if (!parsedResult.success) {
    const details = parsedResult.error.issues
      .map((issue) => `${issue.path.join('.') || 'config'}: ${issue.message}`)
      .join('; ');
    throw new QuireConfigError('QUIRE-CFG-003', `Invalid Quire configuration: ${details}`);
  }

  const output = merged.output ?? 'static';
  const adapter = merged.adapter;
  if (output === 'server' && !adapter) {
    throw new QuireConfigError(
      'QUIRE-CFG-002',
      'output: "server" requires an adapter.',
      'Install an @judexlabs/quire-adapter-* package and configure `adapter`, or set `output: "static"`.',
    );
  }

  const i18n = merged.i18n ? resolveLocales(merged.i18n) : undefined;
  const dataSources: QuireDataSource[] = [...contributions.dataSources];
  if (raw?.data !== undefined) {
    dataSources.push(raw.data);
  }
  const data = await resolveDataSources(dataSources);

  const defaultDocsBasePath = options?.hasCustomHome ? '/docs' : '/';
  const rawMcp = merged.server?.mcp;
  const mcp =
    rawMcp === true
      ? { enabled: true, path: '/mcp' }
      : typeof rawMcp === 'object'
        ? { enabled: true, path: normalizeBasePath(rawMcp.path ?? '/mcp') }
        : { enabled: false, path: '/mcp' };

  const slotModules = [
    ...contributions.themeSlotModules,
    ...(userPatch.theme?.slots && !contributions.themeSlotModules.includes(userPatch.theme.slots)
      ? [userPatch.theme.slots]
      : []),
  ];

  const resolvedSlots = userPatch.theme?.slots ?? contributions.themeSlotModules.at(-1);
  const mdxComponentModules = [
    ...contributions.mdxComponentModules,
    ...(userPatch.mdx?.components &&
    !contributions.mdxComponentModules.includes(userPatch.mdx.components)
      ? [userPatch.mdx.components]
      : []),
  ];
  const explicitMdxComponents = userPatch.mdx?.components;

  const afterBuildHooks = [
    ...contributions.afterBuildHooks,
    ...(adapter?.afterBuild ? [adapter.afterBuild] : []),
  ];
  const checkHooks = [...contributions.checkHooks, ...(adapter?.checks ?? [])];

  return {
    rootDir: path.resolve(rootDir),
    site: {
      title: resolvedTitle,
      description: merged.site?.description ?? '',
      ...(merged.site?.url !== undefined ? { url: merged.site.url } : {}),
      base: normalizeBase(merged.site?.base),
      trailingSlash: merged.site?.trailingSlash ?? 'never',
      head: merged.site?.head ?? [],
    },
    output,
    ...(adapter !== undefined ? { adapter } : {}),
    ...(i18n !== undefined ? { i18n } : {}),
    docs: {
      dir: normalizeRelativeDir(merged.docs?.dir ?? 'docs', 'docs.dir'),
      basePath: normalizeBasePath(merged.docs?.basePath ?? defaultDocsBasePath),
      sidebar: merged.docs?.sidebar ?? 'auto',
      ...(merged.docs?.frontmatterSchema !== undefined
        ? { frontmatterSchema: merged.docs.frontmatterSchema }
        : {}),
    },
    pages: {
      dir: normalizeRelativeDir(merged.pages?.dir ?? 'src/pages', 'pages.dir'),
    },
    mdx: {
      remarkPlugins: [...contributions.remarkPlugins, ...(userPatch.mdx?.remarkPlugins ?? [])],
      rehypePlugins: [...contributions.rehypePlugins, ...(userPatch.mdx?.rehypePlugins ?? [])],
      shikiLanguages: merged.mdx?.shikiLanguages ?? [],
      ...(explicitMdxComponents !== undefined ? { components: explicitMdxComponents } : {}),
      componentModules: mdxComponentModules,
      markdownRenderers: {
        ...contributions.markdownRenderers,
        ...userPatch.mdx?.markdownRenderers,
      },
    },
    theme: {
      ...(merged.theme?.css !== undefined ? { css: merged.theme.css } : {}),
      nav: merged.theme?.nav ?? [],
      footer: merged.theme?.footer ?? {},
      ...(resolvedSlots !== undefined ? { slots: resolvedSlots } : {}),
      slotModules,
      slotOptions: merged.theme?.slotOptions ?? {},
      ...(merged.theme?.components !== undefined ? { components: merged.theme.components } : {}),
      defaultColorMode: merged.theme?.defaultColorMode ?? 'system',
    },
    ai: {
      llmsTxt: merged.ai?.llmsTxt ?? true,
      llmsFullTxt: merged.ai?.llmsFullTxt ?? true,
      markdownMirrors: merged.ai?.markdownMirrors ?? true,
      perLocaleLlms: merged.ai?.perLocaleLlms ?? false,
      ...(merged.ai?.summary !== undefined ? { summary: merged.ai.summary } : {}),
      portalLinks: merged.ai?.portalLinks ?? [],
    },
    search: {
      provider: merged.search?.provider ?? 'pagefind',
    },
    seo: {
      sitemap: merged.seo?.sitemap ?? true,
      robots: merged.seo?.robots ?? true,
    },
    server: {
      apiDir: normalizeRelativeDir(merged.server?.apiDir ?? 'src/api', 'server.apiDir'),
      markdownNegotiation: merged.server?.markdownNegotiation ?? false,
      mcp,
      securityHeaders: merged.server?.securityHeaders ?? true,
      redirects: merged.server?.redirects ?? [],
    },
    data,
    plugins,
    tailwindSources: contributions.tailwindSources,
    vitePlugins: contributions.vitePlugins,
    vite: merged.vite ?? {},
    afterBuildHooks,
    checkHooks,
  };
}
