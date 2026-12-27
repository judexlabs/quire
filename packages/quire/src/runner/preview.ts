import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { preview as vitePreview } from 'vite';
import { loadQuireProject } from './context.ts';

export interface QuirePreviewOptions {
  readonly rootDir?: string;
  readonly port?: number;
  readonly host?: string;
}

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
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] ?? 'application/octet-stream';
}

function stripBasePrefix(pathname: string, base: string): string | null {
  if (base === '/') {
    return pathname;
  }
  const prefix = base.replace(/\/+$/, '');
  if (pathname === prefix || pathname === `${prefix}/`) {
    return '/';
  }
  if (pathname.startsWith(`${prefix}/`)) {
    return pathname.slice(prefix.length);
  }
  return null;
}

function isSafeChildPath(rootDir: string, candidatePath: string): boolean {
  const rel = path.relative(rootDir, candidatePath);
  return !rel.startsWith('..') && !path.isAbsolute(rel);
}

async function resolveStaticFile(distDir: string, pathname: string): Promise<string | undefined> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
  const cleanRel = decoded.replace(/^\/+/, '');
  const directPath = path.resolve(distDir, cleanRel);
  if (!isSafeChildPath(distDir, directPath)) {
    return undefined;
  }
  const candidates =
    cleanRel.length === 0
      ? [path.join(distDir, 'index.html')]
      : [directPath, path.join(directPath, 'index.html'), `${directPath}.html`];

  for (const candidate of candidates) {
    if (!isSafeChildPath(distDir, candidate)) {
      continue;
    }
    try {
      const info = await stat(candidate);
      if (info.isFile()) {
        return candidate;
      }
    } catch {
      continue;
    }
  }
  return undefined;
}

/**
 * Serves pure static `dist/` in static mode or launches Vite preview in server mode.
 */
export async function runQuirePreview(options?: QuirePreviewOptions): Promise<void> {
  const rootDir = path.resolve(options?.rootDir ?? process.cwd());
  const { config } = await loadQuireProject(rootDir);
  const host = options?.host ?? '127.0.0.1';
  const port = options?.port ?? 4173;

  if (config.output === 'server') {
    const viteConfigPath = path.join(rootDir, '.quire', 'vite.config.mjs');
    if (!existsSync(viteConfigPath)) {
      throw new Error('Missing .quire/vite.config.mjs. Run `quire build` first.');
    }
    const server = await vitePreview({
      configFile: viteConfigPath,
      root: rootDir,
      preview: { host, port },
    });
    server.printUrls();
    await new Promise<void>((resolve) => {
      const shutdown = (): void => {
        process.off('SIGINT', shutdown);
        process.off('SIGTERM', shutdown);
        server.httpServer.close(() => resolve());
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    });
    return;
  }

  const distDir = path.join(rootDir, 'dist');
  if (!existsSync(distDir)) {
    throw new Error('Missing dist/ build output. Run `quire build` first.');
  }

  const server = http.createServer((req, res) => {
    const headers: Record<string, string> = {};
    if (config.server.securityHeaders) {
      headers['x-content-type-options'] = 'nosniff';
      headers['x-frame-options'] = 'DENY';
      headers['referrer-policy'] = 'strict-origin-when-cross-origin';
    }
    void (async () => {
      try {
        let rawUrl: URL;
        try {
          rawUrl = new URL(req.url ?? '/', `http://${host}:${port}`);
        } catch {
          res.writeHead(400, { ...headers, 'content-type': 'text/plain; charset=utf-8' });
          res.end(req.method === 'HEAD' ? undefined : 'Bad Request');
          return;
        }

        const relativePathname = stripBasePrefix(rawUrl.pathname, config.site.base);
        const filePath =
          relativePathname !== null
            ? await resolveStaticFile(distDir, relativePathname)
            : undefined;
        if (filePath !== undefined) {
          const body = await readFile(filePath);
          res.writeHead(200, { ...headers, 'content-type': mimeTypeFor(filePath) });
          res.end(req.method === 'HEAD' ? undefined : body);
          return;
        }

        const notFoundPath = path.join(distDir, '404.html');
        if (existsSync(notFoundPath)) {
          const body = await readFile(notFoundPath);
          res.writeHead(404, { ...headers, 'content-type': 'text/html; charset=utf-8' });
          res.end(req.method === 'HEAD' ? undefined : body);
          return;
        }

        res.writeHead(404, { ...headers, 'content-type': 'text/plain; charset=utf-8' });
        res.end(req.method === 'HEAD' ? undefined : 'Not Found');
      } catch {
        if (!res.headersSent) {
          res.writeHead(500, { ...headers, 'content-type': 'text/plain; charset=utf-8' });
        }
        res.end(res.headersSent || req.method === 'HEAD' ? undefined : 'Internal Server Error');
      }
    })();
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const address = server.address();
      const actualPort = typeof address === 'object' && address !== null ? address.port : port;
      console.log(`Quire preview listening at http://${host}:${actualPort}${config.site.base}`);
      resolve();
    });
  });

  await new Promise<void>((resolve) => {
    const shutdown = (): void => {
      process.off('SIGINT', shutdown);
      process.off('SIGTERM', shutdown);
      server.close(() => resolve());
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  });
}
