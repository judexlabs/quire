import type {
  MarkdownComponentRenderer,
  QuireBuildContext,
  QuireCheckHook,
  QuireConfigPatch,
  QuireDataSource,
  QuirePlugin,
} from './types.ts';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeRecords(
  base: Readonly<Record<string, unknown>> | undefined,
  override: Readonly<Record<string, unknown>> | undefined,
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(override ?? {})) {
    const existing = result[key];
    result[key] =
      isPlainRecord(existing) && isPlainRecord(value) ? mergeRecords(existing, value) : value;
  }
  return result;
}

function appendUnique(base: readonly string[], items: readonly string[]): string[] {
  const seen = new Set(base);
  const result = [...base];
  for (const item of items) {
    if (!seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result;
}

/**
 * Merges two partial Quire config patches deterministically.
 * Scalar fields follow override-wins semantics while additive hooks
 * (head tags, remark/rehype plugins, markdownRenderers, redirects) accumulate
 * in declaration order with override keys taking precedence on collisions.
 */
export function mergeConfigPatch(
  base: QuireConfigPatch,
  override: QuireConfigPatch,
): QuireConfigPatch {
  return {
    ...base,
    ...override,
    site:
      base.site || override.site
        ? {
            ...base.site,
            ...override.site,
            ...(base.site?.head || override.site?.head
              ? {
                  head: [...(base.site?.head ?? []), ...(override.site?.head ?? [])],
                }
              : {}),
          }
        : undefined,
    i18n: override.i18n ?? base.i18n,
    docs: base.docs || override.docs ? { ...base.docs, ...override.docs } : undefined,
    pages: base.pages || override.pages ? { ...base.pages, ...override.pages } : undefined,
    mdx:
      base.mdx || override.mdx
        ? {
            ...base.mdx,
            ...override.mdx,
            ...(base.mdx?.remarkPlugins || override.mdx?.remarkPlugins
              ? {
                  remarkPlugins: [
                    ...(base.mdx?.remarkPlugins ?? []),
                    ...(override.mdx?.remarkPlugins ?? []),
                  ],
                }
              : {}),
            ...(base.mdx?.rehypePlugins || override.mdx?.rehypePlugins
              ? {
                  rehypePlugins: [
                    ...(base.mdx?.rehypePlugins ?? []),
                    ...(override.mdx?.rehypePlugins ?? []),
                  ],
                }
              : {}),
            ...(base.mdx?.shikiLanguages || override.mdx?.shikiLanguages
              ? {
                  shikiLanguages: appendUnique(
                    base.mdx?.shikiLanguages ?? [],
                    override.mdx?.shikiLanguages ?? [],
                  ),
                }
              : {}),
            ...(base.mdx?.markdownRenderers || override.mdx?.markdownRenderers
              ? {
                  markdownRenderers: {
                    ...base.mdx?.markdownRenderers,
                    ...override.mdx?.markdownRenderers,
                  },
                }
              : {}),
          }
        : undefined,
    theme:
      base.theme || override.theme
        ? {
            ...base.theme,
            ...override.theme,
            ...(base.theme?.slotOptions || override.theme?.slotOptions
              ? {
                  slotOptions: mergeRecords(base.theme?.slotOptions, override.theme?.slotOptions),
                }
              : {}),
          }
        : undefined,
    ai: base.ai || override.ai ? { ...base.ai, ...override.ai } : undefined,
    search: base.search || override.search ? { ...base.search, ...override.search } : undefined,
    seo:
      base.seo || override.seo
        ? {
            ...base.seo,
            ...override.seo,
            ...(base.seo?.jsonLd || override.seo?.jsonLd
              ? {
                  jsonLd: [...(base.seo?.jsonLd ?? []), ...(override.seo?.jsonLd ?? [])],
                }
              : {}),
          }
        : undefined,
    server:
      base.server || override.server
        ? {
            ...base.server,
            ...override.server,
            ...(base.server?.redirects || override.server?.redirects
              ? {
                  redirects: [
                    ...(base.server?.redirects ?? []),
                    ...(override.server?.redirects ?? []),
                  ],
                }
              : {}),
          }
        : undefined,
    vite: base.vite || override.vite ? mergeRecords(base.vite, override.vite) : undefined,
  };
}

export interface PluginContributions {
  readonly configPatch: QuireConfigPatch;
  readonly remarkPlugins: NonNullable<QuirePlugin['remarkPlugins']>[number][];
  readonly rehypePlugins: NonNullable<QuirePlugin['rehypePlugins']>[number][];
  readonly vitePlugins: unknown[];
  readonly tailwindSources: string[];
  readonly themeSlotModules: string[];
  readonly mdxComponentModules: string[];
  readonly markdownRenderers: Record<string, MarkdownComponentRenderer>;
  readonly dataSources: QuireDataSource[];
  readonly afterBuildHooks: ((context: QuireBuildContext) => void | Promise<void>)[];
  readonly checkHooks: QuireCheckHook[];
}

/**
 * Evaluates plugin config hooks and accumulates additive extension points
 * strictly in plugin declaration order.
 */
export async function collectPluginContributions(
  plugins: readonly QuirePlugin[],
): Promise<PluginContributions> {
  let configPatch: QuireConfigPatch = {};
  const remarkPlugins: NonNullable<QuirePlugin['remarkPlugins']>[number][] = [];
  const rehypePlugins: NonNullable<QuirePlugin['rehypePlugins']>[number][] = [];
  const vitePlugins: unknown[] = [];
  let tailwindSources: string[] = [];
  let themeSlotModules: string[] = [];
  let mdxComponentModules: string[] = [];
  const markdownRenderers: Record<string, MarkdownComponentRenderer> = {};
  const dataSources: QuireDataSource[] = [];
  const afterBuildHooks: ((context: QuireBuildContext) => void | Promise<void>)[] = [];
  const checkHooks: QuireCheckHook[] = [];

  for (const plugin of plugins) {
    if (plugin.config !== undefined) {
      const nextPatch =
        typeof plugin.config === 'function' ? await plugin.config(configPatch) : plugin.config;
      if (nextPatch.mdx?.remarkPlugins) {
        remarkPlugins.push(...nextPatch.mdx.remarkPlugins);
      }
      if (nextPatch.mdx?.rehypePlugins) {
        rehypePlugins.push(...nextPatch.mdx.rehypePlugins);
      }
      if (nextPatch.mdx?.markdownRenderers) {
        Object.assign(markdownRenderers, nextPatch.mdx.markdownRenderers);
      }
      if (nextPatch.theme?.slots) {
        themeSlotModules = appendUnique(themeSlotModules, [nextPatch.theme.slots]);
      }
      if (nextPatch.mdx?.components) {
        mdxComponentModules = appendUnique(mdxComponentModules, [nextPatch.mdx.components]);
      }
      if (nextPatch.data !== undefined) {
        dataSources.push(nextPatch.data);
      }
      configPatch = mergeConfigPatch(configPatch, nextPatch);
    }

    if (plugin.remarkPlugins) {
      remarkPlugins.push(...plugin.remarkPlugins);
    }
    if (plugin.rehypePlugins) {
      rehypePlugins.push(...plugin.rehypePlugins);
    }
    if (plugin.vitePlugins) {
      vitePlugins.push(...plugin.vitePlugins);
    }
    if (plugin.tailwindSources) {
      tailwindSources = appendUnique(tailwindSources, plugin.tailwindSources);
    }
    if (plugin.themeSlots) {
      themeSlotModules = appendUnique(themeSlotModules, [plugin.themeSlots]);
    }
    if (plugin.mdxComponents) {
      mdxComponentModules = appendUnique(mdxComponentModules, [plugin.mdxComponents]);
    }
    if (plugin.markdownRenderers) {
      Object.assign(markdownRenderers, plugin.markdownRenderers);
    }
    if (plugin.data !== undefined) {
      dataSources.push(plugin.data);
    }
    if (plugin.afterBuild) {
      afterBuildHooks.push(plugin.afterBuild);
    }
    if (plugin.checks) {
      checkHooks.push(...plugin.checks);
    }
  }

  return {
    configPatch,
    remarkPlugins,
    rehypePlugins,
    vitePlugins,
    tailwindSources,
    themeSlotModules,
    mdxComponentModules,
    markdownRenderers,
    dataSources,
    afterBuildHooks,
    checkHooks,
  };
}
