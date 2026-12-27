import { QuireLink, useQuireData, useQuireLocale } from '@judexlabs/quire/theme';
import type { ReactElement } from 'react';

export const pageMeta = {
  title: 'Quire L1 Home',
  description: 'Custom bilingual landing page with build-time data.',
};

interface DemoData {
  readonly releaseChannel?: string;
  readonly metricValue?: string;
}

export default function HomePage(): ReactElement {
  const locale = useQuireLocale();
  const data = useQuireData<DemoData>();
  const isZh = locale.code === 'zh-cn';
  const docsHref = isZh ? '/zh-cn/docs' : '/docs';

  return (
    <main className="mx-auto max-w-4xl px-6 py-16">
      <p className="text-xs font-medium uppercase tracking-[0.23em] text-muted-foreground">
        {isZh ? '双语示例' : 'Bilingual Demo'}
      </p>
      <h1 className="mt-4 text-4xl font-semibold tracking-tight text-foreground">
        {isZh ? 'Quire L1 应用外壳' : 'Quire L1 App Shell'}
      </h1>
      <p className="mt-4 text-base text-muted-foreground">
        {isZh
          ? `当前渠道：${data.releaseChannel ?? 'unknown'}，延迟：${data.metricValue ?? 'n/a'}。`
          : `Active channel: ${data.releaseChannel ?? 'unknown'}, latency: ${data.metricValue ?? 'n/a'}.`}
      </p>
      <div className="mt-8 flex gap-4">
        <QuireLink
          href={docsHref}
          className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          {isZh ? '浏览文档' : 'Read Docs'}
        </QuireLink>
      </div>
    </main>
  );
}
