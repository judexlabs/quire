import type { EcosystemLocale } from '../catalog-types.ts';

export const DEFAULT_ORG_HOME_URL = 'https://judexlabs.com';
export const DEFAULT_CHARTER_URL_EN =
  'https://github.com/judexlabs/.github/blob/release/CHARTER.md';

export interface JudexSlotOptions {
  readonly product: string;
  readonly repoUrl: string;
  readonly orgHomeUrl?: string;
  readonly charterUrl?: string;
  readonly catalogUrl?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readOptionalString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

export function resolveJudexSlotOptions(
  slotOptions: Readonly<Record<string, unknown>>,
): Partial<JudexSlotOptions> {
  const raw = slotOptions['judex'];
  if (!isRecord(raw)) {
    return {};
  }
  const product = readOptionalString(raw, 'product');
  const repoUrl = readOptionalString(raw, 'repoUrl');
  const orgHomeUrl = readOptionalString(raw, 'orgHomeUrl');
  const charterUrl = readOptionalString(raw, 'charterUrl');
  const catalogUrl = readOptionalString(raw, 'catalogUrl');
  return {
    ...(product !== undefined ? { product } : {}),
    ...(repoUrl !== undefined ? { repoUrl } : {}),
    ...(orgHomeUrl !== undefined ? { orgHomeUrl } : {}),
    ...(charterUrl !== undefined ? { charterUrl } : {}),
    ...(catalogUrl !== undefined ? { catalogUrl } : {}),
  };
}

export function toEcosystemLocale(localeCode: string): EcosystemLocale {
  return localeCode.toLowerCase() === 'zh-cn' ? 'zh-cn' : 'en';
}
