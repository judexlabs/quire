import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
};

function mimeTypeFor(filePath: string): string {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

function isSafeChildPath(rootDir: string, candidatePath: string): boolean {
  const rel = path.relative(rootDir, candidatePath);
  return !rel.startsWith('..') && !path.isAbsolute(rel);
}

async function resolvePublicDir(): Promise<string | undefined> {
  const candidates = [
    process.env['QUIRE_PUBLIC_DIR'],
    process.argv[1] !== undefined
      ? path.resolve(path.dirname(process.argv[1]), '../public')
      : undefined,
    path.resolve(process.cwd(), '.output/public'),
  ];
  for (const candidate of candidates) {
    if (candidate === undefined) {
      continue;
    }
    try {
      if ((await stat(candidate)).isDirectory()) {
        return candidate;
      }
    } catch {
      continue;
    }
  }
  return undefined;
}

async function resolveStaticFile(publicDir: string, pathname: string): Promise<string | undefined> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
  const cleanRel = decoded.replace(/^\/+/, '');
  const directPath = path.resolve(publicDir, cleanRel);
  if (!isSafeChildPath(publicDir, directPath)) {
    return undefined;
  }
  const candidates =
    cleanRel.length === 0
      ? [path.join(publicDir, 'index.html')]
      : [directPath, path.join(directPath, 'index.html')];

  for (const candidate of candidates) {
    if (!isSafeChildPath(publicDir, candidate)) {
      continue;
    }
    try {
      if ((await stat(candidate)).isFile()) {
        return candidate;
      }
    } catch {
      continue;
    }
  }
  return undefined;
}

/**
 * Wraps a Start SSR `fetch` handler for Nitro `node-server` builds so static
 * post-build artifacts in `.output/public` (including `llms.txt`, `.md` mirrors,
 * and `pagefind/`) are served after Quire's runtime negotiation, redirects, API,
 * and MCP handlers run.
 */
export function createWorkerFallback(
  startFetch: (request: Request) => Response | Promise<Response>,
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'GET' || request.method === 'HEAD') {
      const publicDir = await resolvePublicDir();
      if (publicDir !== undefined) {
        const pathname = new URL(request.url).pathname;
        const filePath = await resolveStaticFile(publicDir, pathname);
        if (filePath !== undefined) {
          const body = request.method === 'HEAD' ? null : await readFile(filePath);
          const headers: Record<string, string> = {
            'content-type': mimeTypeFor(filePath),
          };
          if (pathname.includes('/assets/')) {
            headers['cache-control'] = 'public, max-age=31536000, immutable';
          }
          return new Response(body, { status: 200, headers });
        }
      }
    }
    return await startFetch(request);
  };
}
