# @judexlabs/quire

CLI, hidden TanStack Start / Vite shell generator, virtual modules, and portable Web Fetch server runtime for Quire.

## CLI Commands

- `quire init` — scaffold starter documentation files and missing `package.json` scripts.
- `quire dev` — generate `.quire/` and start the Vite development server with HMR.
- `quire build` — run source boundary checks, content scanning, MDX-to-Markdown lowering, static prerendering, AI/SEO artifacts, Pagefind indexing, and `afterBuild` hooks.
- `quire preview` — serve the built `dist/` output locally.
- `quire check` — execute deterministic source and built checks (`--source-only`, `--built`, `--json`).

## Subpath Exports

- `@judexlabs/quire` — programmatic config, shell, and build exports.
- `@judexlabs/quire/core` — Zod v4 config resolver, content scanner, static MDX-to-Markdown lowerer, AI/SEO builders, and `quire check`.
- `@judexlabs/quire/theme` — router-agnostic default Rubric theme, Base UI primitives, i18n messages, `buildQuirePageHead()`, and 9 typed theme slots (CSS at `./theme/styles.css` and `./theme/fonts.css`).
- `@judexlabs/quire/server` — portable Web Fetch runtime (`createQuireServerHandler`) for API routes, `Accept: text/markdown` negotiation, redirects, security headers, and read-only `/mcp`.
- `@judexlabs/quire/adapters/cloudflare` (and `./adapters/cloudflare/worker-entry`) — Cloudflare Workers adapter (optional peers: `@cloudflare/vite-plugin`, `wrangler`).
- `@judexlabs/quire/adapters/node` (and `./adapters/node/static-fallback`) — Node.js 24+ Nitro adapter (optional peer: `nitro`).
- `@judexlabs/quire/adapters/vercel` — Vercel Build Output API v3 adapter (optional peer: `nitro`).
- `@judexlabs/quire/adapters/netlify` — Netlify Functions adapter (optional peer: `nitro`).

## Requirements

- Node.js `>= 24.0.0`
- `react >= 19.0.0` and `react-dom >= 19.0.0`

## License

MIT
