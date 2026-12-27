# @judexlabs/quire-adapter-node

Node.js server adapter for Quire powered by Nitro (`preset: 'node-server'`).

## Usage

```ts
import { nodeAdapter } from '@judexlabs/quire-adapter-node';
import { defineConfig } from '@judexlabs/quire';

export default defineConfig({
  site: { title: 'My Docs' },
  output: 'server',
  adapter: nodeAdapter(),
});
```

Builds a runnable Node server under `.output/server/index.mjs` and writes prerendered HTML, AI/SEO files, and Pagefind assets to `.output/public`.

## Options

- `outputDir` — override the Nitro output directory (default: `.output`).
- `nitro` — additional Nitro Vite plugin options (excluding `preset`).

## Requirements

- Node.js `>= 24.0.0`
- `@judexlabs/quire >= 0.1.0`

## License

MIT
