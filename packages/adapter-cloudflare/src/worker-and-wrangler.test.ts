import { resolveQuireConfig } from '@judexlabs/quire/core';
import { describe, expect, it } from 'vite-plus/test';
import { cloudflareAdapter } from './index.ts';
import { createWorkerFallback } from './worker-entry.ts';
import { validateWranglerConfig } from './wrangler-check.ts';

describe('cloudflare adapter unit checks', () => {
  it('prepends non-root site.base to required run_worker_first routes', async () => {
    const config = await resolveQuireConfig(
      {
        site: { title: 'CF Base Test', base: '/docs-site/' },
        output: 'server',
        adapter: cloudflareAdapter(),
        i18n: {
          defaultLocale: 'en',
          locales: {
            en: { label: 'English' },
            'zh-cn': { label: 'Chinese' },
          },
        },
        docs: { basePath: '/docs' },
        server: { markdownNegotiation: true, mcp: true },
      },
      '/virtual/cf-base',
    );

    const unprefixed = JSON.stringify({
      name: 'test-worker',
      compatibility_date: '2026-12-27',
      compatibility_flags: ['nodejs_compat'],
      assets: {
        not_found_handling: '404-page',
        html_handling: 'drop-trailing-slash',
        run_worker_first: ['/api/*', '/mcp', '/docs', '/docs/*', '/zh-cn/docs', '/zh-cn/docs/*'],
      },
    });
    const messages = validateWranglerConfig(unprefixed, config, 'wrangler.jsonc')
      .map((d) => d.message)
      .join('\n');
    expect(messages).toContain('/docs-site/api/*');
    expect(messages).toContain('/docs-site/mcp');
    expect(messages).toContain('/docs-site/docs');
    expect(messages).toContain('/docs-site/docs/*');
    expect(messages).toContain('/docs-site/zh-cn/docs');
    expect(messages).toContain('/docs-site/zh-cn/docs/*');

    const prefixed = JSON.stringify({
      name: 'test-worker',
      compatibility_date: '2026-12-27',
      compatibility_flags: ['nodejs_compat'],
      assets: {
        not_found_handling: '404-page',
        html_handling: 'drop-trailing-slash',
        run_worker_first: [
          '/docs-site/api/*',
          '/docs-site/mcp',
          '/docs-site/docs',
          '/docs-site/docs/*',
          '/docs-site/zh-cn/docs',
          '/docs-site/zh-cn/docs/*',
        ],
      },
    });
    expect(validateWranglerConfig(prefixed, config, 'wrangler.jsonc')).toEqual([]);
  });

  it('bypasses env.ASSETS.fetch for non-GET/HEAD requests and cancels discarded 404 bodies', async () => {
    let assetCalls = 0;
    let assetCancelled = false;
    let ssrCancelled = false;
    let ssrCalls = 0;

    const makeBody = (onCancel: () => void): ReadableStream<Uint8Array> =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('not found'));
        },
        cancel() {
          onCancel();
        },
      });

    const fallback = createWorkerFallback(async (req) => {
      ssrCalls += 1;
      if (req.method === 'POST') {
        return new Response('posted', { status: 201 });
      }
      if (req.url.endsWith('/ssr-hit')) {
        return new Response('ssr ok', { status: 200 });
      }
      return new Response(
        makeBody(() => {
          ssrCancelled = true;
        }),
        { status: 404 },
      );
    });

    const env = {
      ASSETS: {
        fetch: async () => {
          assetCalls += 1;
          return new Response(
            makeBody(() => {
              assetCancelled = true;
            }),
            { status: 404 },
          );
        },
      },
    };

    const postRes = await fallback(
      new Request('https://example.com/action', { method: 'POST' }),
      env,
    );
    expect(postRes.status).toBe(201);
    expect(await postRes.text()).toBe('posted');
    expect(assetCalls).toBe(0);
    expect(ssrCalls).toBe(1);

    const ssrHitRes = await fallback(new Request('https://example.com/ssr-hit'), env);
    expect(ssrHitRes.status).toBe(200);
    expect(await ssrHitRes.text()).toBe('ssr ok');
    expect(assetCalls).toBe(1);
    expect(assetCancelled).toBe(true);

    const bothMissRes = await fallback(new Request('https://example.com/missing'), env);
    expect(bothMissRes.status).toBe(404);
    expect(assetCalls).toBe(2);
    expect(ssrCancelled).toBe(true);
    expect(bothMissRes.bodyUsed).toBe(false);
    await bothMissRes.body?.cancel();
  });
});
