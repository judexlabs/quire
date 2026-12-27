# @judexlabs/quire-preset-judex

Judex Labs organization preset for Quire. Configures brand slots, the `EcosystemSwitcher` component, default Cloudflare security `_headers`, and public-repository hygiene checks strictly through Quire's public plugin API.

## Usage

```ts
import { judexPreset } from '@judexlabs/quire-preset-judex';
import { defineConfig } from '@judexlabs/quire';

export default defineConfig({
  site: { title: 'Product Docs', url: 'https://product.judexlabs.com' },
  plugins: [
    judexPreset({
      product: 'quire',
      repoUrl: 'https://github.com/judexlabs/quire',
    }),
  ],
});
```

## What It Provides

- **Slots (`@judexlabs/quire-preset-judex/slots`):** Branded `HeaderBrand` (with `EcosystemSwitcher`) and bilingual `Footer`.
- **Ecosystem Catalog:** Validated `ecosystem.json` loader with strict HTTPS allowlisting for `judexlabs.com`, public `*.judexlabs.com` subdomains, and public `github.com/judexlabs` repositories, plus a static fallback catalog.
- **Hygiene Check (`JUDEX-HYGIENE-001`):** Flags forbidden tracked scratch/env files, private repository references, internal domains, parent `file:../` workspace references, pairing configs, and local home paths.
- **Security Headers:** Writes default `_headers` (`nosniff`, `DENY`, `strict-origin-when-cross-origin`) when none exists yet in `outDir`.

## Requirements

- Node.js `>= 24.0.0`
- `@judexlabs/quire >= 0.1.0`, `react >= 19.0.0`, `react-dom >= 19.0.0`

## License

MIT
