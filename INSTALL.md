# Installing Quire (`@judexlabs/quire`)

Prerequisites: **Node.js `>=24.0.0`** and **React `>=19.0.0`**. Workspace development in this repository uses **`pnpm@12.30.1`**.

---

## 1. Install in a Project (L0 / L1)

Install `@judexlabs/quire` alongside React 19:

```bash
pnpm add @judexlabs/quire react react-dom
```

Or with `npm` / `bun`:

```bash
npm install @judexlabs/quire react react-dom
bun add @judexlabs/quire react react-dom
```

Scaffold a starter `docs/index.mdx` and package scripts (`dev`, `build`, `preview`, `check`):

```bash
pnpm exec quire init
```

Start local development, build static artifacts, and verify:

```bash
pnpm dev
pnpm build
pnpm check
```

---

## 2. Optional Server Adapters (L2)

All four server adapters are bundled inside `@judexlabs/quire` as subpath exports (`@judexlabs/quire/adapters/{cloudflare,node,vercel,netlify}`) with optional peer dependencies — static L0/L1 sites never install `wrangler`, `@cloudflare/vite-plugin`, or `nitro`.

To enable `output: 'server'` (live `Accept: text/markdown` negotiation, read-only `POST /mcp`, redirects, and `src/api/*` Web Fetch routes), install only the peer dependency for your target platform:

| Target Platform    | Subpath Import                         | Optional Peer Install Command                  |
| :----------------- | :------------------------------------- | :--------------------------------------------- |
| Cloudflare Workers | `@judexlabs/quire/adapters/cloudflare` | `pnpm add -D @cloudflare/vite-plugin wrangler` |
| Node.js 24+        | `@judexlabs/quire/adapters/node`       | `pnpm add -D nitro`                            |
| Vercel             | `@judexlabs/quire/adapters/vercel`     | `pnpm add -D nitro`                            |
| Netlify            | `@judexlabs/quire/adapters/netlify`    | `pnpm add -D nitro`                            |

Optional organization preset for Judex Labs sites:

```bash
pnpm add @judexlabs/quire-preset-judex
```

---

## 3. Local Monorepo Setup (Contributors)

Clone the repository and run the full verification suite:

```bash
pnpm install
pnpm build
pnpm check
pnpm test
pnpm docs:build
pnpm docs:check
node tools/verify-hygiene.mjs
```

### Root Scripts

| Script              | Command                                       | Purpose                                                                             |
| :------------------ | :-------------------------------------------- | :---------------------------------------------------------------------------------- |
| `pnpm build`        | Workspace package builds                      | Build internal `core`, `theme`, `adapter-*`, bundled `@judexlabs/quire`, and preset |
| `pnpm check`        | `vp check --deny-warnings && vp test`         | Format, `@judexlabs/remand-lint`, typecheck, and tests                              |
| `pnpm lint`         | `vp check --deny-warnings`                    | Lint, formatting check, and typecheck                                               |
| `pnpm format`       | `vp fmt`                                      | Format repository files                                                             |
| `pnpm test`         | `vp test`                                     | Run unit, contract, and 4-platform E2E tests                                        |
| `pnpm sync:rubric`  | `node scripts/sync-rubric.ts`                 | Refresh Rubric UI primitives and tokens in `theme`                                  |
| `pnpm docs:dev`     | `pnpm --filter @judexlabs/quire-docs dev`     | Start local dev server for `apps/docs`                                              |
| `pnpm docs:build`   | `pnpm --filter @judexlabs/quire-docs build`   | Build the dogfooded `apps/docs` Worker bundle                                       |
| `pnpm docs:check`   | `pnpm --filter @judexlabs/quire-docs check`   | Run `quire check` on `apps/docs`                                                    |
| `pnpm docs:preview` | `pnpm --filter @judexlabs/quire-docs preview` | Preview built `apps/docs` locally                                                   |

---

## 4. Verification

Confirm CLI diagnostics pass cleanly in machine-readable mode:

```bash
pnpm exec quire check --json
```

For Cloudflare Workers L2 projects (`apps/docs` or your own site), verify the built Worker locally with Wrangler:

```bash
npx wrangler dev --local --port 8787
```

Then check `Accept: text/markdown` negotiation and the read-only `/mcp` endpoint:

```bash
curl -sS -H 'Accept: text/markdown' http://127.0.0.1:8787/docs | head -n 20
curl -sS -X POST http://127.0.0.1:8787/mcp \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```
