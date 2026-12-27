import {
  DocsBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useQuireData,
  useQuireLocale,
} from '@judexlabs/quire/theme';
import type { ReactElement } from 'react';
import type { QuireDocsData, QuirePackageKey } from './data-types.ts';

export interface QuireVersionProps {
  readonly pkg?: QuirePackageKey;
}

export interface AdapterMatrixProps {
  readonly locale?: 'en' | 'zh-cn';
}

export function QuireVersion({ pkg = 'quire' }: QuireVersionProps): ReactElement {
  const data = useQuireData<QuireDocsData>();
  const version = data.versions?.[pkg] ?? data.quireVersion ?? '0.0.0';

  return (
    <DocsBadge
      variant="note"
      text={`v${version}`}
      className="align-middle font-mono tabular-nums"
    />
  );
}

export function AdapterMatrix({ locale }: AdapterMatrixProps): ReactElement {
  const activeLocale = useQuireLocale();
  const data = useQuireData<QuireDocsData>();
  const isZh = (locale ?? activeLocale.code) === 'zh-cn';
  const adapters = data.adapters ?? [];

  return (
    <div className="my-5 overflow-x-auto rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{isZh ? '适配器入口' : 'Adapter Entrypoint'}</TableHead>
            <TableHead>{isZh ? '版本' : 'Version'}</TableHead>
            <TableHead>{isZh ? '运行时 / 预设' : 'Runtime / Preset'}</TableHead>
            <TableHead>{isZh ? '静态产物目录' : 'Static Output Dir'}</TableHead>
            <TableHead>
              {isZh ? 'Accept: text/markdown 实时协商' : 'Live Accept: text/markdown'}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {adapters.map((adapter) => (
            <TableRow key={adapter.id}>
              <TableCell>
                <code className="font-mono text-xs">{adapter.pkg}</code>
              </TableCell>
              <TableCell className="font-mono text-xs tabular-nums">{`v${adapter.version}`}</TableCell>
              <TableCell className="text-sm">
                {isZh ? adapter.runtimeZh : adapter.runtimeEn}
              </TableCell>
              <TableCell>
                <code className="font-mono text-xs">{adapter.staticOutDir}</code>
              </TableCell>
              <TableCell className="text-sm">
                {isZh ? adapter.liveNegotiationZh : adapter.liveNegotiationEn}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export const mdxComponents = {
  QuireVersion,
  AdapterMatrix,
};
