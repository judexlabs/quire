import type { QuireApiContext } from '@judexlabs/quire/core';

export function GET(
  _request: Request,
  context: QuireApiContext & { readonly data: Readonly<Record<string, unknown>> },
): Response {
  const adapter = typeof context.data['adapter'] === 'string' ? context.data['adapter'] : 'unknown';
  const runtimeBinding =
    typeof context.env?.['PING_RUNTIME'] === 'string' ? context.env['PING_RUNTIME'] : undefined;
  const hasWaitUntil = typeof context.waitUntil === 'function';
  if (hasWaitUntil) {
    context.waitUntil?.(Promise.resolve('ping-logged'));
  }
  return Response.json({
    ok: true,
    adapter,
    hasEnv: context.env !== undefined,
    hasWaitUntil,
    ...(runtimeBinding !== undefined ? { runtimeBinding } : {}),
  });
}
