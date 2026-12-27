export type * from './types.ts';
export { QuireConfigError, defineConfig, quireConfigSchema, resolveQuireConfig } from './config.ts';
export { collectPluginContributions, mergeConfigPatch } from './plugin.ts';
export {
  resolveLocaleDir,
  resolveLocalizedText,
  toLocalizedPath,
  toMarkdownMirrorPath,
} from './i18n.ts';
export { scanDocs, type DocRecord, type ScanDocsResult } from './content.ts';
export { resolveSidebar, type ResolveSidebarOptions } from './sidebar.ts';
export { rehypeBaseLinks, rewriteBaseHref } from './rehype-base-links.ts';
export { rehypeToc, type TocEntry } from './rehype-toc.ts';
export { createMdxOptions, type MdxRollupOptions } from './mdx-pipeline.ts';
export {
  RUBRIC_LANGUAGES,
  RUBRIC_LANGUAGE_ALIASES,
  RUBRIC_TOKEN_KINDS,
  resolveLanguage,
  type RubricLanguageId,
  type RubricTokenKind,
} from './rubric-code/code-tokens.ts';
export {
  RUBRIC_THEME_NAME,
  getRubricHighlighter,
  kindFromColor,
  rubricTheme,
} from './rubric-code/highlight.ts';
export { rehypeRubricCode, type RehypeRubricCodeOptions } from './rubric-code/rehype-code.ts';
export { BUILTIN_MARKDOWN_RENDERERS } from './builtin-lowerers.ts';
export { lowerMdxToMarkdown, type LowerMdxContext, type LowerMdxResult } from './markdown-lower.ts';
export {
  buildMcpDocsIndex,
  extractMarkdownHeadings,
  stripMarkdownCode,
  type McpDocEntry,
  type McpDocHeading,
  type McpDocsIndex,
} from './mcp-index.ts';
export { buildAiOutputs, type BuildAiOutputsResult } from './llms.ts';
export { buildRobotsTxt, buildSitemapXml, type CanonicalRouteEntry } from './sitemap.ts';
export {
  buildPagefindIndex,
  type BuildPagefindIndexOptions,
  type BuildPagefindIndexResult,
} from './pagefind.ts';
export { checkSource, type CheckSourceOptions } from './check-source.ts';
export { checkBuilt } from './check-built.ts';
export { runQuireCheck, type RunQuireCheckOptions } from './check.ts';
