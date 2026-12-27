export type QuirePackageKey =
  | 'quire'
  | 'core'
  | 'theme'
  | 'preset-judex'
  | 'adapter-cloudflare'
  | 'adapter-node'
  | 'adapter-vercel'
  | 'adapter-netlify';

export type QuirePackageVersions = Readonly<Record<QuirePackageKey, string>>;

export interface AdapterMatrixEntry {
  readonly id: 'cloudflare' | 'node' | 'vercel' | 'netlify';
  readonly pkg: string;
  readonly version: string;
  readonly runtimeEn: string;
  readonly runtimeZh: string;
  readonly staticOutDir: string;
  readonly liveNegotiationEn: string;
  readonly liveNegotiationZh: string;
}

export interface QuireDocsData {
  readonly quireVersion: string;
  readonly versions: QuirePackageVersions;
  readonly adapters: readonly AdapterMatrixEntry[];
}
