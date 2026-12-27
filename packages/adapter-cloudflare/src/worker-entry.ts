export interface CloudflareAssetsBinding {
  fetch(request: Request | URL | string): Promise<Response>;
}

export interface CloudflareWorkerEnv {
  readonly ASSETS?: CloudflareAssetsBinding;
  readonly [key: string]: unknown;
}

/**
 * Wraps a Start SSR `fetch` handler so prerendered static assets in `env.ASSETS`
 * are served first, falling back to SSR on misses and returning the asset 404
 * page if both return 404.
 */
export function createWorkerFallback(
  startFetch: (request: Request) => Response | Promise<Response>,
): (request: Request, env?: unknown) => Promise<Response> {
  return async (request: Request, env?: unknown): Promise<Response> => {
    const cfEnv =
      typeof env === 'object' && env !== null ? (env as CloudflareWorkerEnv) : undefined;
    if (cfEnv?.ASSETS && typeof cfEnv.ASSETS.fetch === 'function') {
      const assetResponse = await cfEnv.ASSETS.fetch(request);
      if (assetResponse.status !== 404) {
        return assetResponse;
      }
      const ssrResponse = await startFetch(request);
      if (ssrResponse.status !== 404) {
        return ssrResponse;
      }
      return assetResponse;
    }
    return await startFetch(request);
  };
}
