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

- `packages/quire` (`@judexlabs/quire`, public) — all-in-one brand-neutral
  engine bundling internal `core`, `theme`, and all 4 platform adapters
  (`./core`, `./theme`, `./server`, `./adapters/{cloudflare,node,vercel,netlify}`),
  CLI (`quire`), hidden `.quire/` TanStack Start / Vite 8 shell generator, and
  virtual modules. Platform SDKs (`@cloudflare/vite-plugin`, `wrangler`,
  `nitro`) are optional `peerDependencies`.
- `packages/preset-judex` (`@judexlabs/quire-preset-judex`, public) — optional
  organization preset isolated from `@judexlabs/quire`.
- `packages/core` (`@judexlabs/quire-core`, `"private": true`) — internal
  framework-agnostic config, plugin, i18n, content scanner, MDX pipeline,
  static AST Markdown lowering, AI/SEO/Pagefind builders, and `quire check`.
- `packages/theme` (`@judexlabs/quire-theme`, `"private": true`) — internal
  router-agnostic default theme, Rubric neutral OKLCH tokens, self-hosted
  variable fonts, i18n UI messages, SEO `<head>` builder, and 9 typed slots.
- `packages/adapter-{cloudflare,vercel,netlify,node}` (`"private": true`) —
  internal platform adapter implementations bundled into `@judexlabs/quire`.
- `apps/docs` — dogfooded bilingual L2 Cloudflare docs portal.
- `examples/` — progressive L0/L1/L2 verification fixtures.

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

### Release & npm Trusted Publishing (OIDC)

- Pushing a unified tag `v<semver>` publishes both public packages (`@judexlabs/quire` and `@judexlabs/quire-preset-judex`) via `.github/workflows/release.yml` (also runnable via `workflow_dispatch` with `tag`).
- Single-package tags (`@judexlabs/quire@<semver>` or `@judexlabs/quire-preset-judex@<semver>`) publish only the targeted package (marking only stable unified tags or stable `@judexlabs/quire` tags as GitHub `--latest`).
- Verify locally before tagging: `node scripts/verify-release-tag.ts --tag v<semver>` and `pnpm smoke:pack` (packs both tarballs, asserts zero unpublished internal package references and zero `node:` leaks in browser/edge bundles, and runs isolated L0 static + L2 Cloudflare standalone consumer builds/checks).
- **npmjs.com Trusted Publisher settings** (configure on both packages): Publisher `GitHub Actions`, owner `judexlabs`, repository `quire`, workflow filename `release.yml`, blank environment name.
