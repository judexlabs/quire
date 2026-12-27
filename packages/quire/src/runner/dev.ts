import path from 'node:path';
import {
  resolveSidebar,
  scanDocs,
  type DocRecord,
  type ResolvedQuireConfig,
  type SidebarGroup,
} from '@judexlabs/quire-core';
import { createServer, type ViteDevServer } from 'vite';
import { discoverCustomPages } from '../shell-discovery.ts';
import { generateQuireShell } from '../shell-gen.ts';
import { assertStaticServerBoundary, formatDiagnostic, loadQuireProject } from './context.ts';

export interface QuireDevOptions {
  readonly rootDir?: string;
  readonly port?: number;
  readonly host?: string;
  readonly base?: string;
}

function resolveSidebarsByLocale(
  docs: readonly DocRecord[],
  config: ResolvedQuireConfig,
): Record<string, readonly SidebarGroup[]> {
  const locales = config.i18n ? Object.keys(config.i18n.locales) : ['en'];
  const sidebars: Record<string, readonly SidebarGroup[]> = {};
  for (const locale of locales) {
    sidebars[locale] = resolveSidebar(docs, config, { locale });
  }
  return sidebars;
}

function isWithinDir(filePath: string, dirPath: string): boolean {
  const rel = path.relative(dirPath, filePath);
  return rel.length > 0 && !rel.startsWith('..') && !path.isAbsolute(rel);
}

async function prepareShell(
  rootDir: string,
  base: string | undefined,
  cacheBust: boolean,
): Promise<{
  readonly config: ResolvedQuireConfig;
  readonly configModulePath?: string;
  readonly viteConfigPath: string;
}> {
  const project = await loadQuireProject(rootDir, {
    ...(base !== undefined ? { base } : {}),
    cacheBust,
  });
  const boundaryErrors = (await assertStaticServerBoundary(project.config)).filter(
    (item) => item.severity === 'error',
  );
  if (boundaryErrors.length > 0) {
    for (const diagnostic of boundaryErrors) {
      console.error(formatDiagnostic(diagnostic));
    }
    throw new Error(`Static/server boundary check failed with ${boundaryErrors.length} error(s).`);
  }

  const scanned = await scanDocs(project.config);
  const sidebars = resolveSidebarsByLocale(scanned.docs, project.config);
  const pages = await discoverCustomPages(project.config);
  const shell = await generateQuireShell(project.config, {
    docs: scanned.docs,
    sidebars,
    pages,
    hasCustomHome: project.hasCustomHome,
    outDir: 'dist',
    ...(project.configModulePath !== undefined
      ? { configModulePath: project.configModulePath }
      : {}),
  });
  return {
    config: project.config,
    ...(project.configModulePath !== undefined
      ? { configModulePath: project.configModulePath }
      : {}),
    viteConfigPath: shell.viteConfigPath,
  };
}

/**
 * Starts Quire's development server directly via Vite's Node API against `.quire/vite.config.mjs`,
 * regenerating `.quire/` when routes or `quire.config.*` change.
 */
export async function runQuireDev(options?: QuireDevOptions): Promise<void> {
  const rootDir = path.resolve(options?.rootDir ?? process.cwd());
  let current = await prepareShell(rootDir, options?.base, false);

  const server: ViteDevServer = await createServer({
    configFile: current.viteConfigPath,
    root: rootDir,
    server: {
      ...(options?.port !== undefined ? { port: options.port } : {}),
      ...(options?.host !== undefined ? { host: options.host } : {}),
    },
  });

  const docsDir = path.resolve(rootDir, current.config.docs.dir);
  const pagesDir = path.resolve(rootDir, current.config.pages.dir);
  const apiDir = path.resolve(rootDir, current.config.server.apiDir);
  server.watcher.add([docsDir, pagesDir]);
  if (current.config.output === 'server') {
    server.watcher.add([apiDir]);
  }
  if (current.configModulePath !== undefined) {
    server.watcher.add([current.configModulePath]);
  }

  let debounceTimer: NodeJS.Timeout | undefined;
  let pendingConfigReload = false;
  let regenerating = false;

  const scheduleRegenerate = (reloadConfig: boolean): void => {
    pendingConfigReload = pendingConfigReload || reloadConfig;
    if (debounceTimer !== undefined) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(() => {
      if (regenerating) {
        scheduleRegenerate(false);
        return;
      }
      const needsRestart = pendingConfigReload;
      pendingConfigReload = false;
      regenerating = true;
      void prepareShell(rootDir, options?.base, needsRestart)
        .then(async (next) => {
          current = next;
          if (needsRestart) {
            await server.restart();
          }
        })
        .catch((error: unknown) => {
          console.error(error instanceof Error ? error.message : String(error));
        })
        .finally(() => {
          regenerating = false;
        });
    }, 100);
  };

  server.watcher.on('add', (filePath: string) => {
    const absPath = path.resolve(filePath);
    if (
      isWithinDir(absPath, docsDir) ||
      isWithinDir(absPath, pagesDir) ||
      (current.config.output === 'server' && isWithinDir(absPath, apiDir))
    ) {
      scheduleRegenerate(true);
    }
  });
  server.watcher.on('unlink', (filePath: string) => {
    const absPath = path.resolve(filePath);
    if (
      isWithinDir(absPath, docsDir) ||
      isWithinDir(absPath, pagesDir) ||
      (current.config.output === 'server' && isWithinDir(absPath, apiDir))
    ) {
      scheduleRegenerate(true);
    }
  });
  server.watcher.on('change', (filePath: string) => {
    const absPath = path.resolve(filePath);
    if (current.configModulePath !== undefined && absPath === current.configModulePath) {
      scheduleRegenerate(true);
    }
  });

  await server.listen();
  server.printUrls();

  await new Promise<void>((resolve) => {
    let closed = false;
    const shutdown = (): void => {
      if (closed) {
        return;
      }
      closed = true;
      if (debounceTimer !== undefined) {
        clearTimeout(debounceTimer);
      }
      process.off('SIGINT', shutdown);
      process.off('SIGTERM', shutdown);
      void server.close().finally(() => resolve());
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  });
}
