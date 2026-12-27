import '#nitro/virtual/polyfills';
import { useNitroApp } from 'nitro/app';

const nitroApp = useNitroApp();
const ONE_YEAR_IN_SECONDS = 31_536_000;

// WHY: Use rest parameters so handler.length === 1; srvx/loader treats length >= 2 as Node (req, res).
const handler = async (req, ...rest) => {
  const context = rest[0];
  req.runtime ??= { name: 'netlify' };
  req.waitUntil ??= context?.waitUntil?.bind(context);
  req.ip ??= req.headers.get('x-nf-client-connection-ip') || undefined;
  const response = await nitroApp.fetch(req);
  const isr = req.context?.routeRules?.isr;
  if (isr) {
    const maxAge = typeof isr === 'number' ? isr : ONE_YEAR_IN_SECONDS;
    const revalidateDirective =
      typeof isr === 'number' ? `stale-while-revalidate=${ONE_YEAR_IN_SECONDS}` : 'must-revalidate';
    if (!response.headers.has('Cache-Control')) {
      response.headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
    }
    if (!response.headers.has('Netlify-CDN-Cache-Control')) {
      response.headers.set(
        'Netlify-CDN-Cache-Control',
        `public, max-age=${maxAge}, ${revalidateDirective}, durable`,
      );
    }
  }
  return response;
};

export { handler as default };
