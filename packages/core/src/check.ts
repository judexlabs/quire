import path from 'node:path';
import { checkBuilt } from './check-built.ts';
import { checkSource } from './check-source.ts';
import type { CheckDiagnostic, CheckResult, ResolvedQuireConfig } from './types.ts';

export interface RunQuireCheckOptions {
  readonly mode: 'source' | 'built' | 'all';
  readonly distDir?: string;
  readonly data?: Record<string, unknown>;
}

/**
 * Runs deterministic source checks, built artifact checks, and registered plugin/adapter
 * `checks` hooks for the requested phase (`source`, `built`, or `all`).
 */
export async function runQuireCheck(
  config: ResolvedQuireConfig,
  options: RunQuireCheckOptions,
): Promise<CheckResult> {
  const distDir = path.resolve(options.distDir ?? path.join(config.rootDir, 'dist', 'client'));
  const diagnostics: CheckDiagnostic[] = [];

  if (options.mode === 'source' || options.mode === 'all') {
    const sourceDiagnostics =
      options.data !== undefined
        ? await checkSource(config, { data: options.data })
        : await checkSource(config);
    diagnostics.push(...sourceDiagnostics);
    for (const hook of config.checkHooks) {
      diagnostics.push(
        ...(await hook({
          rootDir: config.rootDir,
          outDir: distDir,
          config,
          phase: 'source',
        })),
      );
    }
  }

  if (options.mode === 'built' || options.mode === 'all') {
    diagnostics.push(...(await checkBuilt(config, distDir)));
    for (const hook of config.checkHooks) {
      diagnostics.push(
        ...(await hook({
          rootDir: config.rootDir,
          outDir: distDir,
          config,
          phase: 'built',
        })),
      );
    }
  }

  let errorCount = 0;
  let warningCount = 0;
  for (const diagnostic of diagnostics) {
    if (diagnostic.severity === 'error') {
      errorCount += 1;
    } else if (diagnostic.severity === 'warning') {
      warningCount += 1;
    }
  }

  return {
    ok: errorCount === 0,
    phase: options.mode,
    diagnostics,
    errorCount,
    warningCount,
  };
}
