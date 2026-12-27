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
- `@judexlabs/quire/core` — re-export of `@judexlabs/quire-core`.
- `@judexlabs/quire/theme` — re-export of `@judexlabs/quire-theme`.
- `@judexlabs/quire/server` — portable Web Fetch runtime (`createQuireServerHandler`) for API routes, `Accept: text/markdown` negotiation, redirects, security headers, and read-only `/mcp`.

## Requirements

- Node.js `>= 24.0.0`
- `react >= 19.0.0` and `react-dom >= 19.0.0`

## License

MIT
