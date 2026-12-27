# @judexlabs/quire-core

Framework-agnostic core engine for Quire documentation sites.

## What It Provides

- **Config & Plugins:** `defineConfig`, `resolveQuireConfig`, Zod v4 validation (`QUIRE-CFG-*`), plugin merging, and `QuirePlugin` / `QuireAdapter` contracts.
- **Content & i18n:** Frontmatter scanning, schema validation, auto/explicit sidebars with `_meta.json`, locale resolution, and deterministic Markdown mirror path mapping.
- **MDX & AI Lowering:** Shared MDX/remark/rehype pipeline (`createMdxOptions`, rubric syntax highlighting), static MDX-to-Markdown lowering (`lowerMdxToMarkdown`), `llms.txt`, `llms-full.txt`, and `mcp-index.json`.
- **Search, SEO & Checks:** Pagefind indexing (`buildPagefindIndex`), `sitemap.xml`, `robots.txt`, and deterministic source/built verification (`runQuireCheck`, `checkSource`, `checkBuilt`).

## Requirements

- Node.js `>= 24.0.0`

## License

MIT
