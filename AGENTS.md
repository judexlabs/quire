# AGENTS.md — Quire

## Visibility & Dual Licensing

`judexlabs/quire` is a **PUBLIC, dual-licensed** repository hosted on default
branch `release`. Every tracked file, comment, test fixture, and commit
message is publicly visible.

- **Code, packages, CLI, theme, adapters, plugins, and tooling:** MIT License
  (`LICENSE`).
- **Documentation prose under `apps/docs/`:** Creative Commons Attribution 4.0
  International (`CC BY 4.0`, see `LICENSE-DOCS`).
- **Trademarks, brand assets, & self-hosted fonts:** Reserved marks and
  `SIL OFL-1.1` variable font attributions (`Inter`, `JetBrains Mono`) live in
  `NOTICE`.

## Repository Layout

- `packages/core` (`@judexlabs/quire-core`) — framework-agnostic config, plugin,
  i18n, content scanner, MDX pipeline, static AST Markdown lowering, AI/SEO/
  Pagefind builders, and deterministic `quire check`.
- `packages/theme` (`@judexlabs/quire-theme`) — router-agnostic default theme
  and UI primitives. _(planned)_
- `packages/quire` (`@judexlabs/quire`) — CLI, TanStack Start / Vite+ shell,
  virtual modules, and L2 Fetch runtime. _(planned)_
- `packages/adapter-{cloudflare,vercel,netlify,node}` — optional peer-installed
  server adapters. _(planned)_
- `packages/preset-judex` — optional organization preset isolated from core,
  theme, and CLI packages. _(planned)_
- `apps/docs` — dogfooded documentation site. _(planned)_
- `examples/` — progressive L0/L1/L2 verification fixtures. _(planned)_

## Public Hygiene & Security Boundaries

- **Strictly self-contained:** never add relative `file:../` dependencies,
  sibling workspace overrides, or references to private repositories or internal
  domains.
- **No branding leakage:** keep `@judexlabs/quire-core`,
  `@judexlabs/quire-theme`, `@judexlabs/quire`, and adapter packages free of
  organization-specific branding, URLs, or switcher chrome.
- **No secrets or local paths:** never commit API keys, tokens, `.env*` files
  (except `.env.example`), `.dev.vars*` (except `.dev.vars.example`), or
  machine-specific absolute filesystem paths.
- **No scratch artifacts:** keep `.superpowers/` and `docs/superpowers/`
  untracked and ignored.
- **Module discipline:** keep source files under 500 lines and
  `max-exports-per-module <= 6` (override only on explicit barrel `src/index.ts`
  files and synced UI primitive files).

## Development & Verification

Prerequisites: Node.js `>=24.0.0` and `pnpm@12.30.1`.

```bash
pnpm install
pnpm build
pnpm lint
pnpm format
pnpm test
pnpm check
```

- `pnpm lint` runs `vp check --deny-warnings` (`@judexlabs/remand-lint/oxlint/all`,
  `vite-plus/prefer-vite-plus-imports`, `typeAware: true`, `typeCheck: true`).
- Import test helpers from `'vite-plus/test'` and avoid test doubles (`vi.fn`,
  `vi.spyOn`, `vi.mock`).
- Inspect `git status` and `git diff` before committing. Do not run `git push`,
  `pnpm publish`, or `wrangler deploy` without explicit user confirmation.
