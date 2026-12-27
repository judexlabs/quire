<div align="center">
  <a href="https://quire.judexlabs.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/judexlabs/.github/release/brand/judex-mark-dark.svg" />
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/judexlabs/.github/release/brand/judex-mark-light.svg" />
      <img alt="Quire" src="https://raw.githubusercontent.com/judexlabs/.github/release/brand/judex-mark-light.svg" width="48" height="48" />
    </picture>
  </a>
  <h1>Quire</h1>
  <p><strong>Minimal AI-native documentation engine on TanStack Start, React 19, and Rubric neutral OKLCH tokens.</strong></p>
  <p>
    <a href="https://quire.judexlabs.com">Overview</a> &#183;
    <a href="https://quire.judexlabs.com/docs">Docs</a> &#183;
    <a href="./INSTALL.md">Install</a> &#183;
    <a href="https://quire.judexlabs.com/docs/cli-and-check">CLI &amp; Checks</a> &#183;
    <a href="https://github.com/judexlabs/quire">GitHub</a>
  </p>
</div>

## Quick Start

```bash
pnpm add @judexlabs/quire react react-dom
pnpm exec quire init
pnpm dev
pnpm build && pnpm check
```

Requires **Node.js `>=24.0.0`** and **React `>=19.0.0`**. See [`INSTALL.md`](./INSTALL.md) for package manager options, L2 server adapters, and local workspace setup.

## Progressive Tiers

| Tier          | Configuration                         | Capabilities                                                                                  |
| :------------ | :------------------------------------ | :-------------------------------------------------------------------------------------------- |
| **L0 Docs**   | `docs/` only (zero config)            | Prerendered HTML, `.md` mirrors, `llms.txt`, `llms-full.txt`, `mcp-index.json`, `sitemap.xml` |
| **L1 Shell**  | `quire.config.ts` + `src/pages/`      | Bilingual `i18n`, custom landing pages, paired MDX lowerers, theme slots, Pagefind search     |
| **L2 Server** | `output: 'server'` + platform adapter | Live `Accept: text/markdown` negotiation, read-only `POST /mcp`, redirects, `src/api/*`       |

## Packages

| Package                               | Role                                                                                                           |
| :------------------------------------ | :------------------------------------------------------------------------------------------------------------- |
| `@judexlabs/quire`                    | CLI (`quire`), hidden `.quire/` TanStack Start / Vite 8 shell generator, virtual modules, and L2 Fetch runtime |
| `@judexlabs/quire-core`               | Zod v4 config resolver, content scanner, static MDX-to-Markdown lowerer, AI/SEO builders, and `quire check`    |
| `@judexlabs/quire-theme`              | Router-agnostic default theme, Rubric neutral OKLCH tokens, Base UI primitives, and 9 typed theme slots        |
| `@judexlabs/quire-preset-judex`       | Optional Judex Labs `QuirePlugin` (`HeaderBrand`, `EcosystemSwitcher`, `Footer`, `_headers`, hygiene guard)    |
| `@judexlabs/quire-adapter-cloudflare` | Cloudflare Workers adapter and `wrangler.jsonc` (`QUIRE-CF-001`) validator                                     |
| `@judexlabs/quire-adapter-node`       | Node.js 24+ Nitro server adapter                                                                               |
| `@judexlabs/quire-adapter-vercel`     | Vercel Build Output API v3 adapter                                                                             |
| `@judexlabs/quire-adapter-netlify`    | Netlify Functions adapter                                                                                      |

## Core Capabilities

- **Zero visible boilerplate:** Keeps TanStack Start, Vite 8, and Tailwind CSS v4 internals hidden inside `.quire/` while exposing typed `src/pages/`, `src/mdx/`, `src/theme/slots.tsx`, and `src/api/` conventions.
- **Deterministic static Markdown lowering:** Compiles `.md` and `.mdx` through both React HTML and a pure-AST Markdown pipeline (zero runtime `eval`) so `.md` mirrors, `llms-full.txt`, and `mcp-index.json` never leak raw JSX or ESM statements.
- **AI & search outputs built in:** Emits per-route `.md` mirrors, `llms.txt`, `llms-full.txt` (with optional per-locale indexes), `sitemap.xml` with `hreflang`, flat `404.html`, and pruned Pagefind indexes.
- **Portable L2 server & read-only MCP:** Serves `Accept: text/markdown` negotiation, canonical redirects, Web Fetch `src/api/*` routes, security headers, and a 3-tool read-only `POST /mcp` endpoint (`list_pages`, `read_page`, `search_docs`).
- **Fail-closed `quire check`:** Validates config, frontmatter, i18n slug parity, sidebar coverage, internal links and `#anchors`, static MDX lowerability, AI artifacts, machine/localhost leaks, and adapter config (`QUIRE-*`).

## Documentation

| Topic                          | Link                                                                                                 |
| :----------------------------- | :--------------------------------------------------------------------------------------------------- |
| Getting started (L0 / L1 / L2) | [quire.judexlabs.com/docs/getting-started](https://quire.judexlabs.com/docs/getting-started)         |
| `quire.config.ts` reference    | [quire.judexlabs.com/docs/configuration](https://quire.judexlabs.com/docs/configuration)             |
| MDX & static AI outputs        | [quire.judexlabs.com/docs/mdx-and-ai](https://quire.judexlabs.com/docs/mdx-and-ai)                   |
| Theming, OKLCH & slots         | [quire.judexlabs.com/docs/theming-and-rubric](https://quire.judexlabs.com/docs/theming-and-rubric)   |
| Server runtime & adapters      | [quire.judexlabs.com/docs/server-and-adapters](https://quire.judexlabs.com/docs/server-and-adapters) |
| Plugins & Judex preset         | [quire.judexlabs.com/docs/plugins-and-presets](https://quire.judexlabs.com/docs/plugins-and-presets) |
| CLI & `QUIRE-*` diagnostics    | [quire.judexlabs.com/docs/cli-and-check](https://quire.judexlabs.com/docs/cli-and-check)             |

## License

Source code, packages, CLI, theme, adapters, plugins, and tooling are licensed under **MIT** ([LICENSE](./LICENSE)). Documentation prose under `apps/docs/` is licensed under **CC BY 4.0** ([LICENSE-DOCS](./LICENSE-DOCS)). Trademarks, brand marks, and bundled SIL OFL-1.1 variable fonts (`Inter`, `JetBrains Mono`) are covered in [NOTICE](./NOTICE).

---

<p align="center">
  Part of <a href="https://judexlabs.com"><strong>Judex Labs</strong></a> &#183;
  <a href="https://github.com/judexlabs">All Projects</a> &#183;
  <a href="https://judexlabs.com/docs">Docs</a> &#183;
  <a href="https://github.com/orgs/judexlabs/discussions">Discussions</a>
</p>
