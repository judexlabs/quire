import type { Options as RollupMdxOptions } from '@mdx-js/rollup';
import rehypeAutolinkHeadings from 'rehype-autolink-headings';
import rehypeSlug from 'rehype-slug';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkMdxFrontmatter from 'remark-mdx-frontmatter';
import { QuireConfigError } from './config.ts';
import { rehypeBaseLinks } from './rehype-base-links.ts';
import { rehypeToc } from './rehype-toc.ts';
import { rehypeRubricCode } from './rubric-code/rehype-code.ts';
import type { MdxPluggable, ResolvedQuireConfig } from './types.ts';

export type MdxRollupOptions = Pick<
  RollupMdxOptions,
  'remarkPlugins' | 'rehypePlugins' | 'providerImportSource' | 'jsxImportSource' | 'development'
>;

type PluginList = NonNullable<RollupMdxOptions['remarkPlugins']>;
type PluginEntry = PluginList[number];

function toPluginEntry(plugin: MdxPluggable, kind: 'remark' | 'rehype'): PluginEntry {
  if (typeof plugin === 'function') {
    return plugin as PluginEntry;
  }
  if (Array.isArray(plugin)) {
    const [head, ...rest] = plugin;
    if (typeof head === 'function') {
      return [head as PluginEntry, ...rest] as PluginEntry;
    }
  }
  throw new QuireConfigError(
    'QUIRE-MDX-002',
    `String ${kind} plugin specifiers are not supported in createMdxOptions.`,
    `Import and pass the ${kind} plugin function directly instead of a module name string.`,
  );
}

/**
 * Builds the standard Quire MDX/remark/rehype compilation options from a resolved config.
 */
export function createMdxOptions(config: ResolvedQuireConfig): MdxRollupOptions {
  const remarkPlugins: PluginEntry[] = [
    remarkFrontmatter,
    [remarkMdxFrontmatter, { name: 'frontmatter' }],
    remarkGfm,
    ...config.mdx.remarkPlugins.map((plugin) => toPluginEntry(plugin, 'remark')),
  ];

  const rubricCodePlugin: PluginEntry =
    config.mdx.shikiLanguages.length > 0
      ? [rehypeRubricCode, { langs: config.mdx.shikiLanguages }]
      : rehypeRubricCode;

  const rehypePlugins: PluginEntry[] = [
    rehypeSlug,
    rehypeToc,
    [
      rehypeAutolinkHeadings,
      {
        behavior: 'append',
        test: ['h2', 'h3', 'h4'],
        properties: {
          className: ['rubric-heading-anchor'],
          ariaHidden: true,
          tabIndex: -1,
        },
        content: {
          type: 'text',
          value: '#',
        },
      },
    ],
    [rehypeBaseLinks, config.site.base],
    rubricCodePlugin,
    ...config.mdx.rehypePlugins.map((plugin) => toPluginEntry(plugin, 'rehype')),
  ];

  return {
    remarkPlugins,
    rehypePlugins,
  };
}
