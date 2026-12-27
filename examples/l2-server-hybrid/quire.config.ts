import { defineConfig } from '@judexlabs/quire';
import type { QuireAdapter } from '@judexlabs/quire/core';

async function resolveAdapter(name: string): Promise<QuireAdapter> {
  switch (name) {
    case 'cloudflare': {
      const { cloudflareAdapter } = await import('@judexlabs/quire/adapters/cloudflare');
      return cloudflareAdapter();
    }
    case 'vercel': {
      const { vercelAdapter } = await import('@judexlabs/quire/adapters/vercel');
      return vercelAdapter();
    }
    case 'netlify': {
      const { netlifyAdapter } = await import('@judexlabs/quire/adapters/netlify');
      return netlifyAdapter();
    }
    case 'node': {
      const { nodeAdapter } = await import('@judexlabs/quire/adapters/node');
      return nodeAdapter();
    }
    default:
      throw new Error(`Unsupported QUIRE_ADAPTER value: "${name}"`);
  }
}

const adapterName = process.env['QUIRE_ADAPTER'] ?? 'node';
const adapter = await resolveAdapter(adapterName);

export default defineConfig({
  site: {
    title: 'Quire L2 Hybrid Demo',
    description: 'Server-mode hybrid documentation fixture verifying multi-platform adapters.',
    url: 'https://hybrid.example.com',
  },
  output: 'server',
  adapter,
  docs: {
    basePath: '/docs',
  },
  server: {
    markdownNegotiation: true,
    mcp: true,
    securityHeaders: true,
  },
  theme: {
    nav: [
      { label: 'Home', href: '/' },
      { label: 'Docs', href: '/docs' },
    ],
  },
  data: () => ({
    adapter: adapterName,
  }),
});
