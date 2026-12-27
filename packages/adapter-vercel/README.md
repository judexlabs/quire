# @judexlabs/quire-adapter-vercel

Vercel Build Output API v3 server adapter for Quire powered by Nitro (`preset: 'vercel'`).

## Usage

```ts
import { vercelAdapter } from '@judexlabs/quire-adapter-vercel';
import { defineConfig } from '@judexlabs/quire';

export default defineConfig({
  site: { title: 'My Docs' },
  output: 'server',
  adapter: vercelAdapter(),
});
```

Writes static HTML, AI/SEO artifacts, and Pagefind assets to `.vercel/output/static`. When `server.markdownNegotiation` is enabled, `afterBuild` inserts a header-conditioned `Accept: text/markdown` route (respecting `site.base` and `q=0`) ahead of `{ handle: 'filesystem' }` in `.vercel/output/config.json`.

## Options

- `outputDir` — override the Vercel Build Output directory (default: `.vercel/output`).
- `nitro` — additional Nitro Vite plugin options (excluding `preset`).

## Requirements

- Node.js `>= 24.0.0`
- `@judexlabs/quire >= 0.1.0`

## License

MIT
