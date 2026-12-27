export interface CloudflareAssetsBinding {
  fetch(request: Request | URL | string): Promise<Response>;
}

export interface CloudflareWorkerEnv {
  readonly ASSETS?: CloudflareAssetsBinding;
  readonly [key: string]: unknown;
}

/**
 * Wraps a Start SSR `fetch` handler so prerendered static assets in `env.ASSETS`
 * are served first on `GET`/`HEAD` requests, falling back to SSR on misses (and
 * cancelling the discarded body) while keeping the asset 404 page if both miss.
 */
export function createWorkerFallback(
  startFetch: (request: Request) => Response | Promise<Response>,
): (request: Request, env?: unknown) => Promise<Response> {
  return async (request: Request, env?: unknown): Promise<Response> => {
    const cfEnv =
      typeof env === 'object' && env !== null ? (env as CloudflareWorkerEnv) : undefined;
    const isReadMethod = request.method === 'GET' || request.method === 'HEAD';
    if (isReadMethod && cfEnv?.ASSETS && typeof cfEnv.ASSETS.fetch === 'function') {
      const assetResponse = await cfEnv.ASSETS.fetch(request);
      if (assetResponse.status !== 404) {
        return assetResponse;
      }
      const ssrResponse = await startFetch(request);
      if (ssrResponse.status !== 404) {
        void assetResponse.body?.cancel();
        return ssrResponse;
      }
      void ssrResponse.body?.cancel();
      return assetResponse;
    }
    return await startFetch(request);
  };
}
