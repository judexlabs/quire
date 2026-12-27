# @judexlabs/quire-adapter-cloudflare

Cloudflare Workers server adapter for Quire powered by `@cloudflare/vite-plugin`.

## Usage

```ts
import { cloudflareAdapter } from '@judexlabs/quire-adapter-cloudflare';
import { defineConfig } from '@judexlabs/quire';

export default defineConfig({
  site: { title: 'My Docs' },
  output: 'server',
  adapter: cloudflareAdapter(),
});
```

## Verification

During `quire check --source-only`, the adapter validates `wrangler.jsonc` (`QUIRE-CF-001`) for:

- valid calendar `compatibility_date >= "2026-08-04"`
- `compatibility_flags` containing `"nodejs_compat"`
- `assets.not_found_handling: "404-page"` and `assets.html_handling: "drop-trailing-slash"`
- `assets.run_worker_first` covering `/api/*`, optional MCP path, and localized docs prefixes when `server.markdownNegotiation` is enabled (evaluating negative `!` exclusions)

## Requirements

- Node.js `>= 24.0.0`
- `@judexlabs/quire >= 0.1.0`

## License

MIT
