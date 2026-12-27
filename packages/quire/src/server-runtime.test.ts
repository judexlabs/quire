import type { McpDocsIndex } from '@judexlabs/quire-core';
import { describe, expect, it } from 'vite-plus/test';
import { createQuireServerHandler } from './server/runtime.ts';

const sampleMcpIndex: McpDocsIndex = {
  version: 1,
  siteTitle: 'Sample Docs',
  siteDescription: 'Test documentation site',
  siteUrl: 'https://example.org',
  defaultLocale: 'en',
  locales: ['en', 'zh-cn'],
  docs: [
    {
      locale: 'en',
      slug: '',
      title: 'Documentation Home',
      description: 'Welcome to Sample Docs',
      url: '/docs',
      markdownPath: '/docs/index.md',
      markdown: '# Documentation Home\n\nWelcome to Sample Docs.\n',
      headings: [{ id: 'documentation-home', text: 'Documentation Home', depth: 1 }],
    },
    {
      locale: 'en',
      slug: 'guide',
      title: 'Installation Guide',
      description: 'How to install with pnpm',
      url: 'https://example.org/docs/guide',
      markdownPath: '/docs/guide.md',
      markdown: '# Installation Guide\n\nRun `pnpm add sample-docs` to install.\n',
      headings: [{ id: 'installation-guide', text: 'Installation Guide', depth: 1 }],
    },
    {
      locale: 'en',
      slug: 'docs',
      title: 'Nested Docs Page',
      description: 'Ambiguous leaf route',
      url: '/docs/docs',
      markdownPath: '/docs/docs.md',
      markdown: '# Nested Docs Page\n\nLeaf document.\n',
      headings: [{ id: 'nested-docs-page', text: 'Nested Docs Page', depth: 1 }],
    },
  ],
};

function createTestHandler(options?: { trailingSlash?: 'never' | 'always' }) {
  const waitUntilCalls: Promise<unknown>[] = [];
  const handler = createQuireServerHandler({
    config: {
      site: {
        base: '/',
        trailingSlash: options?.trailingSlash ?? 'never',
      },
      server: {
        markdownNegotiation: true,
        mcp: { enabled: true, path: '/mcp' },
        securityHeaders: true,
        redirects: [
          { from: '/old-guide', to: '/docs/guide', status: 301 },
          { from: '/external-docs', to: 'https://example.net/ref', status: 302 },
        ],
      },
      data: { release: 'v1' },
    },
    markdownMirrors: {
      '/docs/index.md': '# Docs Index\n\nRoot mirror.\n',
      '/docs/guide.md': '# Guide\n\nGuide mirror.\n',
      '/docs/docs.md': '# Nested Docs\n\nAmbiguous leaf mirror.\n',
    },
    routeToMirrorPath: {
      '/docs': '/docs/index.md',
      '/docs/guide': '/docs/guide.md',
      '/docs/docs': '/docs/docs.md',
    },
    mcpIndex: sampleMcpIndex,
    apiRoutes: [
      {
        path: '/api/ping',
        handlers: {
          GET: async (_req, ctx) => {
            const bgTask = Promise.resolve('logged');
            ctx.waitUntil?.(bgTask);
            return Response.json({
              ok: true,
              envKey: ctx.env?.['API_LABEL'],
              release: ctx.data['release'],
              hasWaitUntil: typeof ctx.waitUntil === 'function',
              search: ctx.url.search,
            });
          },
        },
      },
      {
        path: '/api/items/$id',
        handlers: {
          GET: async (_req, ctx) => Response.json({ id: ctx.params['id'] }),
        },
      },
    ],
    fallback: async () =>
      new Response('<html><body>HTML Fallback</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }),
  });

  return { handler, waitUntilCalls };
}

function assertSecurityHeaders(headers: Headers) {
  expect(headers.get('x-content-type-options')).toBe('nosniff');
  expect(headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  expect(headers.get('x-frame-options')).toBe('DENY');
}

describe('createQuireServerHandler', () => {
  it('negotiates Accept: text/markdown on doc routes with Vary: Accept and security headers', async () => {
    const { handler } = createTestHandler();

    const indexRes = await handler.fetch(
      new Request('https://example.org/docs', { headers: { accept: 'text/markdown' } }),
    );
    expect(indexRes.status).toBe(200);
    expect(indexRes.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(indexRes.headers.get('vary')).toContain('Accept');
    assertSecurityHeaders(indexRes.headers);
    expect(await indexRes.text()).toBe('# Docs Index\n\nRoot mirror.\n');

    const guideRes = await handler.fetch(
      new Request('https://example.org/docs/guide', {
        headers: { accept: 'text/markdown, text/html;q=0.8' },
      }),
    );
    expect(guideRes.status).toBe(200);
    expect(await guideRes.text()).toBe('# Guide\n\nGuide mirror.\n');

    const nestedDocsRes = await handler.fetch(
      new Request('https://example.org/docs/docs', { headers: { accept: 'text/markdown' } }),
    );
    expect(nestedDocsRes.status).toBe(200);
    expect(await nestedDocsRes.text()).toBe('# Nested Docs\n\nAmbiguous leaf mirror.\n');

    const browserRes = await handler.fetch(
      new Request('https://example.org/docs', {
        headers: { accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
      }),
    );
    expect(browserRes.status).toBe(200);
    expect(browserRes.headers.get('content-type')).toContain('text/html');
    assertSecurityHeaders(browserRes.headers);

    const rejectedMdRes = await handler.fetch(
      new Request('https://example.org/docs', {
        headers: { accept: 'text/markdown;q=0, text/html;q=1' },
      }),
    );
    expect(rejectedMdRes.headers.get('content-type')).toContain('text/html');
  });

  it('applies canonical trailing-slash 301 and configured redirects preserving query strings', async () => {
    const { handler } = createTestHandler({ trailingSlash: 'never' });

    const slashRes = await handler.fetch(new Request('https://example.org/docs/?tab=api'));
    expect(slashRes.status).toBe(301);
    expect(slashRes.headers.get('location')).toBe('/docs?tab=api');
    assertSecurityHeaders(slashRes.headers);

    const ruleRes = await handler.fetch(new Request('https://example.org/old-guide?ref=nav'));
    expect(ruleRes.status).toBe(301);
    expect(ruleRes.headers.get('location')).toBe('/docs/guide?ref=nav');

    const externalRes = await handler.fetch(new Request('https://example.org/external-docs'));
    expect(externalRes.status).toBe(302);
    expect(externalRes.headers.get('location')).toBe('https://example.net/ref');

    const alwaysSlash = createTestHandler({ trailingSlash: 'always' }).handler;
    const addSlashRes = await alwaysSlash.fetch(new Request('https://example.org/docs?a=1'));
    expect(addSlashRes.status).toBe(301);
    expect(addSlashRes.headers.get('location')).toBe('/docs/?a=1');
  });

  it('handles read-only Streamable HTTP JSON-RPC 2.0 /mcp requests', async () => {
    const { handler } = createTestHandler();

    const getRes = await handler.fetch(new Request('https://example.org/mcp', { method: 'GET' }));
    expect(getRes.status).toBe(405);
    expect(getRes.headers.get('allow')).toBe('POST');

    const initRes = await handler.fetch(
      new Request('https://example.org/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { protocolVersion: '2025-03-26' },
        }),
      }),
    );
    expect(initRes.status).toBe(200);
    const initJson = (await initRes.json()) as {
      result: { protocolVersion: string; serverInfo: { name: string } };
    };
    expect(initJson.result.protocolVersion).toBe('2025-03-26');
    expect(initJson.result.serverInfo.name).toBe('Sample Docs');

    const notifyRes = await handler.fetch(
      new Request('https://example.org/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      }),
    );
    expect(notifyRes.status).toBe(202);

    const listRes = await handler.fetch(
      new Request('https://example.org/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      }),
    );
    const listJson = (await listRes.json()) as {
      result: { tools: readonly { name: string }[] };
    };
    expect(listJson.result.tools.map((t) => t.name)).toEqual([
      'list_pages',
      'read_page',
      'search_docs',
    ]);

    const pagesRes = await handler.fetch(
      new Request('https://example.org/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: { name: 'list_pages', arguments: { locale: 'en' } },
        }),
      }),
    );
    const pagesJson = (await pagesRes.json()) as {
      result: { content: readonly { text: string }[] };
    };
    expect(pagesJson.result.content[0]?.text).toContain('/docs/guide');

    const readRes = await handler.fetch(
      new Request('https://example.org/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: { name: 'read_page', arguments: { path: '/docs/guide' } },
        }),
      }),
    );
    const readJson = (await readRes.json()) as {
      result: { content: readonly { text: string }[] };
    };
    expect(readJson.result.content[0]?.text).toContain('pnpm add sample-docs');

    const searchRes = await handler.fetch(
      new Request('https://example.org/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 5,
          method: 'tools/call',
          params: { name: 'search_docs', arguments: { query: 'pnpm' } },
        }),
      }),
    );
    const searchJson = (await searchRes.json()) as {
      result: { content: readonly { text: string }[] };
    };
    expect(searchJson.result.content[0]?.text).toContain('Installation Guide');

    const badToolRes = await handler.fetch(
      new Request('https://example.org/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 6,
          method: 'tools/call',
          params: { name: 'delete_page', arguments: {} },
        }),
      }),
    );
    const badToolJson = (await badToolRes.json()) as { error: { code: number } };
    expect(badToolJson.error.code).toBe(-32602);
  });

  it('dispatches src/api/* Web Fetch handlers with params, url, env, waitUntil, and data', async () => {
    const { handler, waitUntilCalls } = createTestHandler();
    const ctx = {
      waitUntil: (promise: Promise<unknown>) => {
        waitUntilCalls.push(promise);
      },
    };

    const pingRes = await handler.fetch(
      new Request('https://example.org/api/ping?verbose=1'),
      { API_LABEL: 'edge' },
      ctx,
    );
    expect(pingRes.status).toBe(200);
    assertSecurityHeaders(pingRes.headers);
    expect(await pingRes.json()).toEqual({
      ok: true,
      envKey: 'edge',
      release: 'v1',
      hasWaitUntil: true,
      search: '?verbose=1',
    });
    expect(waitUntilCalls).toHaveLength(1);

    const itemRes = await handler.fetch(new Request('https://example.org/api/items/abc'));
    expect(itemRes.status).toBe(200);
    expect(await itemRes.json()).toEqual({ id: 'abc' });

    const methodRes = await handler.fetch(
      new Request('https://example.org/api/ping', { method: 'DELETE' }),
    );
    expect(methodRes.status).toBe(405);
    expect(methodRes.headers.get('allow')).toContain('GET');
  });
});
