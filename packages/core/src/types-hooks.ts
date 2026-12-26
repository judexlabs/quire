import type { CheckDiagnostic } from './types-diagnostics.ts';
import type { ResolvedQuireConfig } from './types-config.ts';

export interface QuireCheckContext {
  readonly rootDir: string;
  readonly outDir: string;
  readonly config: ResolvedQuireConfig;
  readonly phase: 'source' | 'built';
}

export type QuireCheckHook = (
  context: QuireCheckContext,
) => readonly CheckDiagnostic[] | Promise<readonly CheckDiagnostic[]>;

export interface QuireBuildContext {
  readonly rootDir: string;
  readonly outDir: string;
  readonly config: ResolvedQuireConfig;
}
