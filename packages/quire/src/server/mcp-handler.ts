import type { McpDocEntry, McpDocsIndex } from '@judexlabs/quire-core';

export interface McpHandlerOptions {
  readonly path?: string;
}

interface JsonRpcRequest {
  readonly jsonrpc: '2.0';
  readonly id?: string | number | null;
  readonly method: string;
  readonly params?: Readonly<Record<string, unknown>>;
}

const MCP_TOOLS = [
  {
    name: 'list_pages',
    description: 'List documentation pages indexed in this site.',
    inputSchema: {
      type: 'object',
      properties: {
        locale: { type: 'string', description: 'Optional locale code filter.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'read_page',
    description: 'Read the lowered Markdown content for a documentation page.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Page URL or markdown mirror path.' },
        slug: { type: 'string', description: 'Page slug.' },
        locale: { type: 'string', description: 'Optional locale code filter.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'search_docs',
    description: 'Search indexed documentation pages by keyword.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query text.' },
        locale: { type: 'string', description: 'Optional locale code filter.' },
        limit: { type: 'number', description: 'Maximum results (1-25).' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJsonRpcRequest(value: unknown): JsonRpcRequest | undefined {
  if (!isRecord(value) || value['jsonrpc'] !== '2.0' || typeof value['method'] !== 'string') {
    return undefined;
  }
  const rawId = value['id'];
  const id =
    rawId === null || typeof rawId === 'string' || typeof rawId === 'number' ? rawId : undefined;
  const params = isRecord(value['params']) ? value['params'] : undefined;
  return {
    jsonrpc: '2.0',
    method: value['method'],
    ...(id !== undefined ? { id } : {}),
    ...(params !== undefined ? { params } : {}),
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function jsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  status = 200,
): Response {
  return jsonResponse({ jsonrpc: '2.0', id, error: { code, message } }, status);
}

function jsonRpcResult(id: string | number | null, result: unknown): Response {
  return jsonResponse({ jsonrpc: '2.0', id, result });
}

function toolTextResult(text: string, isError = false): Record<string, unknown> {
  return {
    content: [{ type: 'text', text }],
    ...(isError ? { isError: true } : {}),
  };
}

function normalizeLookupPath(value: string): string {
  const trimmed = value.trim();
  let pathname = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      pathname = new URL(trimmed).pathname;
    } catch {
      pathname = trimmed;
    }
  }
  const clean = pathname.split(/[?#]/)[0]?.trim() ?? '';
  if (clean === '' || clean === '/') {
    return '/';
  }
  const leading = clean.startsWith('/') ? clean : `/${clean}`;
  return leading.length > 1 ? leading.replace(/\/+$/, '') || '/' : leading;
}

function findDoc(
  docs: readonly McpDocEntry[],
  args: Readonly<Record<string, unknown>>,
): McpDocEntry | undefined {
  const locale = typeof args['locale'] === 'string' ? args['locale'] : undefined;
  const scoped = locale !== undefined ? docs.filter((doc) => doc.locale === locale) : docs;

  if (typeof args['path'] === 'string' && args['path'].trim().length > 0) {
    const target = normalizeLookupPath(args['path']);
    return scoped.find(
      (doc) =>
        normalizeLookupPath(doc.url) === target || normalizeLookupPath(doc.markdownPath) === target,
    );
  }
  if (typeof args['slug'] === 'string') {
    const targetSlug = args['slug'].trim().replace(/^\/+|\/+$/g, '');
    return scoped.find((doc) => doc.slug === targetSlug);
  }
  return undefined;
}

function scoreDoc(doc: McpDocEntry, terms: readonly string[]): number {
  const titleLower = doc.title.toLowerCase();
  const descLower = doc.description.toLowerCase();
  const headingsLower = doc.headings.map((h) => h.text.toLowerCase()).join(' ');
  const bodyLower = doc.markdown.toLowerCase();

  let score = 0;
  for (const term of terms) {
    if (titleLower.includes(term)) {
      score += 4;
    }
    if (headingsLower.includes(term)) {
      score += 3;
    }
    if (descLower.includes(term)) {
      score += 2;
    }
    if (bodyLower.includes(term)) {
      score += 1;
    }
  }
  return score;
}

function executeToolCall(
  index: McpDocsIndex,
  name: string,
  args: Readonly<Record<string, unknown>>,
):
  | { readonly ok: true; readonly result: Record<string, unknown> }
  | { readonly ok: false; readonly message: string } {
  switch (name) {
    case 'list_pages': {
      const locale = typeof args['locale'] === 'string' ? args['locale'] : undefined;
      const pages = index.docs
        .filter((doc) => locale === undefined || doc.locale === locale)
        .map((doc) => ({
          locale: doc.locale,
          title: doc.title,
          description: doc.description,
          url: doc.url,
          markdownPath: doc.markdownPath,
        }));
      return { ok: true, result: toolTextResult(JSON.stringify(pages, null, 2)) };
    }
    case 'read_page': {
      const doc = findDoc(index.docs, args);
      if (!doc) {
        return { ok: true, result: toolTextResult('Page not found.', true) };
      }
      return { ok: true, result: toolTextResult(doc.markdown) };
    }
    case 'search_docs': {
      const query = typeof args['query'] === 'string' ? args['query'].trim() : '';
      if (query.length === 0) {
        return { ok: false, message: 'search_docs requires a non-empty string query.' };
      }
      const locale = typeof args['locale'] === 'string' ? args['locale'] : undefined;
      const rawLimit =
        typeof args['limit'] === 'number' && Number.isFinite(args['limit']) ? args['limit'] : 10;
      const limit = Math.min(25, Math.max(1, Math.floor(rawLimit)));
      const terms = query
        .toLowerCase()
        .split(/\s+/)
        .filter((term) => term.length > 0);
      const ranked = index.docs
        .filter((doc) => locale === undefined || doc.locale === locale)
        .map((doc) => ({ doc, score: scoreDoc(doc, terms) }))
        .filter((item) => item.score > 0)
        .sort((left, right) => right.score - left.score)
        .slice(0, limit)
        .map(({ doc, score }) => ({
          locale: doc.locale,
          title: doc.title,
          description: doc.description,
          url: doc.url,
          markdownPath: doc.markdownPath,
          score,
        }));
      return { ok: true, result: toolTextResult(JSON.stringify(ranked, null, 2)) };
    }
    default:
      return { ok: false, message: `Unknown or unsupported read-only tool: ${name}` };
  }
}

/**
 * Creates a strictly read-only Streamable HTTP JSON-RPC 2.0 handler exposing
 * `list_pages`, `read_page`, and `search_docs` over a static `McpDocsIndex`.
 */
export function createMcpHandler(
  index: McpDocsIndex,
  _options?: McpHandlerOptions,
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
        status: 405,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          allow: 'POST',
        },
      });
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return jsonRpcError(null, -32700, 'Parse error', 400);
    }

    const req = parseJsonRpcRequest(rawBody);
    if (!req) {
      return jsonRpcError(null, -32600, 'Invalid Request', 400);
    }
    const id = req.id ?? null;

    if (req.method.startsWith('notifications/') && req.id === undefined) {
      return new Response(null, { status: 202 });
    }

    switch (req.method) {
      case 'initialize': {
        const requestedVersion =
          isRecord(req.params) && typeof req.params['protocolVersion'] === 'string'
            ? req.params['protocolVersion']
            : '2025-03-26';
        return jsonRpcResult(id, {
          protocolVersion: requestedVersion,
          capabilities: { tools: {} },
          serverInfo: {
            name: index.siteTitle,
            version: String(index.version),
          },
        });
      }
      case 'ping':
        return jsonRpcResult(id, {});
      case 'tools/list':
        return jsonRpcResult(id, { tools: MCP_TOOLS });
      case 'tools/call': {
        if (!isRecord(req.params) || typeof req.params['name'] !== 'string') {
          return jsonRpcError(id, -32602, 'Invalid params: tool name is required.');
        }
        const args = isRecord(req.params['arguments']) ? req.params['arguments'] : {};
        const outcome = executeToolCall(index, req.params['name'], args);
        if (!outcome.ok) {
          return jsonRpcError(id, -32602, outcome.message);
        }
        return jsonRpcResult(id, outcome.result);
      }
      default:
        return jsonRpcError(id, -32601, `Method not found: ${req.method}`);
    }
  };
}
