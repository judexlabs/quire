export type CheckSeverity = 'error' | 'warning' | 'info';

export interface CheckDiagnostic {
  readonly code: string;
  readonly severity: CheckSeverity;
  readonly message: string;
  readonly file?: string;
  readonly line?: number;
  readonly column?: number;
  readonly hint?: string;
}

export interface CheckResult {
  readonly ok: boolean;
  readonly phase: 'source' | 'built' | 'all';
  readonly diagnostics: readonly CheckDiagnostic[];
  readonly errorCount: number;
  readonly warningCount: number;
}

export type MdxPluggable =
  | string
  | ((...args: never[]) => unknown)
  | readonly [string | ((...args: never[]) => unknown), ...(readonly unknown[])];

export type QuireDataSource =
  | Readonly<Record<string, unknown>>
  | (() => Promise<Readonly<Record<string, unknown>>> | Readonly<Record<string, unknown>>);

export interface ResolveQuireConfigOptions {
  readonly hasCustomHome?: boolean;
}
