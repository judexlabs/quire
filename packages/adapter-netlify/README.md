# @judexlabs/quire-adapter-netlify

Netlify server adapter for Quire powered by Nitro (`preset: 'netlify'`).

## Usage

```ts
import { netlifyAdapter } from '@judexlabs/quire-adapter-netlify';
import { defineConfig } from '@judexlabs/quire';

export default defineConfig({
  site: { title: 'My Docs' },
  output: 'server',
  adapter: netlifyAdapter(),
});
```

Emits `.netlify/v1/{functions/**,config.json}` with default security headers and writes prerendered HTML, AI/SEO artifacts, and Pagefind assets to `dist`.

## Markdown Negotiation Caveat

Netlify's emitted function configuration sets `preferStatic: true`, and `.netlify/v1/config.json` redirects cannot match arbitrary `Accept` request headers ahead of static files. Live-CDN `Accept: text/markdown` negotiation on prerendered routes requires a custom Netlify Edge Function or disabling prerendering for negotiated routes.

## Requirements

- Node.js `>= 24.0.0`
- `@judexlabs/quire >= 0.1.0`

## License

MIT
