import path from 'node:path';
import { QuireConfigError, runQuireCheck, type CheckResult } from '@judexlabs/quire-core';
import { formatDiagnostic, loadQuireProject } from './context.ts';

export interface QuireCheckCommandOptions {
  readonly rootDir?: string;
  readonly mode?: 'source' | 'built' | 'all';
  readonly json?: boolean;
  readonly base?: string;
}

/**
 * Executes `quire check` against source files, built output, or both, returning
 * exit code `0` on pass and `1` when errors are reported.
 */
export async function runQuireCheckCommand(options?: QuireCheckCommandOptions): Promise<number> {
  const rootDir = path.resolve(options?.rootDir ?? process.cwd());
  const mode = options?.mode ?? 'all';
  const asJson = options?.json === true;

  let result: CheckResult;
  try {
    const { config } = await loadQuireProject(
      rootDir,
      options?.base !== undefined ? { base: options.base } : undefined,
    );
    const distDir =
      config.output === 'static'
        ? path.join(config.rootDir, 'dist')
        : path.resolve(config.rootDir, config.adapter?.staticOutDir ?? path.join('dist', 'client'));
    result = await runQuireCheck(config, {
      mode,
      distDir,
      data: { ...config.data },
    });
  } catch (error) {
    const diagnostic =
      error instanceof QuireConfigError
        ? error.diagnostic
        : {
            code: 'QUIRE-CFG-003',
            severity: 'error' as const,
            message: error instanceof Error ? error.message : String(error),
          };
    result = {
      ok: false,
      phase: mode,
      diagnostics: [diagnostic],
      errorCount: 1,
      warningCount: 0,
    };
  }

  if (asJson) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const diagnostic of result.diagnostics) {
      const output = formatDiagnostic(diagnostic);
      if (diagnostic.severity === 'error') {
        console.error(output);
      } else {
        console.log(output);
      }
    }
    if (result.ok) {
      console.log(`quire check (${mode}): ok (${result.warningCount} warning(s))`);
    } else {
      console.error(
        `quire check (${mode}): failed (${result.errorCount} error(s), ${result.warningCount} warning(s))`,
      );
    }
  }

  return result.ok ? 0 : 1;
}
