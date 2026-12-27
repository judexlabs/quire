import { resolveQuireConfig } from '@judexlabs/quire-core';
import { describe, expect, it } from 'vite-plus/test';
import { cloudflareAdapter } from './index.ts';
import { validateWranglerConfig } from './wrangler-check.ts';

describe('validateWranglerConfig lexer, negative exclusions, and calendar dates', () => {
  it('preserves ,} and ,] inside JSON strings while stripping real trailing commas and comments', async () => {
    const config = await resolveQuireConfig(
      {
        site: { title: 'CF JSONC' },
        output: 'server',
        adapter: cloudflareAdapter(),
      },
      '/virtual/cf-jsonc',
    );

    const raw = [
      '{',
      '  // inline comment',
      '  "name": "worker-,}-and-,]",',
      '  "compatibility_date": "2026-12-27",',
      '  "compatibility_flags": ["nodejs_compat", /* trailing */ ],',
      '  "vars": { "SAMPLE": "a,}b,]c", },',
      '  "assets": {',
      '    "not_found_handling": "404-page",',
      '    "html_handling": "drop-trailing-slash",',
      '    "run_worker_first": ["/api/*",],',
      '  },',
      '}',
    ].join('\n');

    expect(validateWranglerConfig(raw, config, 'wrangler.jsonc')).toEqual([]);
  });

  it('rejects negative ! exclusions that carve out required routes from run_worker_first', async () => {
    const docsSubConfig = await resolveQuireConfig(
      {
        site: { title: 'CF Neg Sub' },
        output: 'server',
        adapter: cloudflareAdapter(),
        docs: { basePath: '/docs' },
        server: { markdownNegotiation: true },
      },
      '/virtual/cf-neg-sub',
    );

    const docsRootConfig = await resolveQuireConfig(
      {
        site: { title: 'CF Neg Root' },
        output: 'server',
        adapter: cloudflareAdapter(),
        docs: { basePath: '/' },
        server: { markdownNegotiation: true },
      },
      '/virtual/cf-neg-root',
    );

    const excludedDocs = JSON.stringify({
      name: 'test-worker',
      compatibility_date: '2026-12-27',
      compatibility_flags: ['nodejs_compat'],
      assets: {
        not_found_handling: '404-page',
        html_handling: 'drop-trailing-slash',
        run_worker_first: ['/*', '!/docs/*'],
      },
    });

    const subDiags = validateWranglerConfig(excludedDocs, docsSubConfig, 'wrangler.jsonc');
    expect(subDiags.some((d) => d.code === 'QUIRE-CF-001' && d.message.includes('/docs/*'))).toBe(
      true,
    );

    const rootDiags = validateWranglerConfig(excludedDocs, docsRootConfig, 'wrangler.jsonc');
    expect(rootDiags.some((d) => d.code === 'QUIRE-CF-001' && d.message.includes('/*'))).toBe(true);

    const excludedAssetsOnly = JSON.stringify({
      name: 'test-worker',
      compatibility_date: '2026-12-27',
      compatibility_flags: ['nodejs_compat'],
      assets: {
        not_found_handling: '404-page',
        html_handling: 'drop-trailing-slash',
        run_worker_first: ['/*', '!/assets/*', '!/pagefind/*'],
      },
    });
    expect(validateWranglerConfig(excludedAssetsOnly, docsSubConfig, 'wrangler.jsonc')).toEqual([]);
    expect(validateWranglerConfig(excludedAssetsOnly, docsRootConfig, 'wrangler.jsonc')).toEqual(
      [],
    );
  });

  it('rejects impossible calendar dates in compatibility_date', async () => {
    const config = await resolveQuireConfig(
      {
        site: { title: 'CF Date' },
        output: 'server',
        adapter: cloudflareAdapter(),
      },
      '/virtual/cf-date',
    );

    for (const badDate of ['2026-02-30', '2026-13-01', '2026-00-10']) {
      const raw = JSON.stringify({
        name: 'test-worker',
        compatibility_date: badDate,
        compatibility_flags: ['nodejs_compat'],
        assets: {
          not_found_handling: '404-page',
          html_handling: 'drop-trailing-slash',
          run_worker_first: ['/api/*'],
        },
      });
      const diags = validateWranglerConfig(raw, config, 'wrangler.jsonc');
      expect(
        diags.some((d) => d.code === 'QUIRE-CF-001' && d.message.includes('compatibility_date')),
      ).toBe(true);
    }
  });

  it('requires assets.run_worker_first to cover configured server.redirects routes (with base prefix)', async () => {
    const config = await resolveQuireConfig(
      {
        site: { title: 'CF Redirects', base: '/portal/' },
        output: 'server',
        adapter: cloudflareAdapter(),
        server: {
          redirects: [{ from: '/old-guide', to: '/docs/new-guide', status: 301 }],
        },
      },
      '/virtual/cf-redirects',
    );

    const uncovered = JSON.stringify({
      name: 'test-worker',
      compatibility_date: '2026-12-27',
      compatibility_flags: ['nodejs_compat'],
      assets: {
        not_found_handling: '404-page',
        html_handling: 'drop-trailing-slash',
        run_worker_first: ['/portal/api/*'],
      },
    });
    const diags = validateWranglerConfig(uncovered, config, 'wrangler.jsonc');
    expect(
      diags.some((d) => d.code === 'QUIRE-CF-001' && d.message.includes('/portal/old-guide')),
    ).toBe(true);

    const covered = JSON.stringify({
      name: 'test-worker',
      compatibility_date: '2026-12-27',
      compatibility_flags: ['nodejs_compat'],
      assets: {
        not_found_handling: '404-page',
        html_handling: 'drop-trailing-slash',
        run_worker_first: ['/portal/api/*', '/portal/old-guide'],
      },
    });
    expect(validateWranglerConfig(covered, config, 'wrangler.jsonc')).toEqual([]);
  });
});
