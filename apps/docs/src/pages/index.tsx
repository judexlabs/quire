import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CopyButton,
  QuireLink,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useQuireData,
  useQuireLocale,
} from '@judexlabs/quire/theme';
import { ArrowRight, BookOpen, Cpu, Layers, ShieldCheck } from 'lucide-react';
import type { ReactElement } from 'react';
import type { QuireDocsData } from '../mdx/data-types.ts';

export const pageMeta = {
  title: {
    en: 'Quire — Minimal AI-native documentation engine',
    'zh-cn': 'Quire — 极简 AI 原生文档引擎',
  },
  description: {
    en: 'Progressive L0/L1/L2 documentation engine built on TanStack Start, React 19, Vite 8, and Rubric neutral OKLCH tokens.',
    'zh-cn':
      '基于 TanStack Start、React 19、Vite 8 与 Rubric 中性 OKLCH 设计令牌的渐进式 L0/L1/L2 文档引擎。',
  },
  jsonLd: [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Quire',
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'macOS, Linux, Windows',
      url: 'https://quire.judexlabs.com',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
    },
  ],
};

interface TierExample {
  readonly value: 'l0' | 'l1' | 'l2';
  readonly tabEn: string;
  readonly tabZh: string;
  readonly summaryEn: string;
  readonly summaryZh: string;
  readonly installCmd: string;
  readonly files: string;
  readonly snippet: string;
}

const TIER_EXAMPLES: readonly TierExample[] = [
  {
    value: 'l0',
    tabEn: 'L0 · Docs-Only',
    tabZh: 'L0 · 纯文档',
    summaryEn:
      'Zero config required. Drop Markdown or MDX files under docs/ and emit static HTML, Markdown mirrors, llms.txt, sitemap.xml, and Pagefind search.',
    summaryZh:
      '无需配置文件。在 docs/ 下放入 Markdown 或 MDX 文件，即可输出静态 HTML、Markdown 镜像、llms.txt、sitemap.xml 与 Pagefind 搜索。',
    installCmd: 'pnpm add @judexlabs/quire react react-dom',
    files: 'docs/index.mdx\npackage.json',
    snippet:
      'pnpm exec quire init\npnpm exec quire dev\npnpm exec quire build\npnpm exec quire check',
  },
  {
    value: 'l1',
    tabEn: 'L1 · App Shell',
    tabZh: 'L1 · 应用外壳',
    summaryEn:
      'Add quire.config.ts, bilingual i18n, custom landing pages, slot overrides, and custom MDX components with paired static Markdown lowerers.',
    summaryZh:
      '添加 quire.config.ts、双语国际化、自定义首页、主题插槽以及配套静态 Markdown 降级器的自定义 MDX 组件。',
    installCmd: 'pnpm add @judexlabs/quire react react-dom',
    files:
      'quire.config.ts\nsrc/pages/index.tsx\nsrc/mdx/components.tsx\nsrc/mdx/markdown.ts\ndocs/{en,zh-cn}/*.mdx',
    snippet: [
      "import { defineConfig } from '@judexlabs/quire';",
      "import { markdownRenderers } from './src/mdx/markdown.ts';",
      '',
      'export default defineConfig({',
      "  site: { title: 'My Docs', url: 'https://docs.example.com' },",
      '  i18n: {',
      "    defaultLocale: 'en',",
      "    locales: { en: { label: 'English' }, 'zh-cn': { label: '简体中文' } },",
      '  },',
      '  mdx: { markdownRenderers },',
      '});',
    ].join('\n'),
  },
  {
    value: 'l2',
    tabEn: 'L2 · Server & Edge',
    tabZh: 'L2 · 服务端与边缘',
    summaryEn:
      'Opt into output: "server" with a platform adapter for live Accept: text/markdown negotiation, read-only /mcp, and Web Fetch src/api/* routes.',
    summaryZh:
      '开启 output: "server" 并接入平台适配器，获得实时 Accept: text/markdown 协商、只读 /mcp 端点以及 Web Fetch src/api/* 路由。',
    installCmd:
      'pnpm add @judexlabs/quire react react-dom && pnpm add -D @cloudflare/vite-plugin wrangler',
    files: 'quire.config.ts\nwrangler.jsonc\nsrc/api/ping.ts\ndocs/{en,zh-cn}/*.mdx',
    snippet: [
      "import { defineConfig } from '@judexlabs/quire';",
      "import { cloudflareAdapter } from '@judexlabs/quire/adapters/cloudflare';",
      '',
      'export default defineConfig({',
      "  site: { title: 'My Docs', url: 'https://docs.example.com' },",
      "  output: 'server',",
      '  adapter: cloudflareAdapter(),',
      '  server: {',
      '    markdownNegotiation: true,',
      '    mcp: true,',
      '    securityHeaders: true,',
      '  },',
      '});',
    ].join('\n'),
  },
];

interface PillarItem {
  readonly slug: string;
  readonly icon: typeof BookOpen;
  readonly titleEn: string;
  readonly titleZh: string;
  readonly descEn: string;
  readonly descZh: string;
}

const PILLARS: readonly PillarItem[] = [
  {
    slug: 'configuration',
    icon: Layers,
    titleEn: 'Single-File Configuration',
    titleZh: '单文件强类型配置',
    descEn:
      'Zod v4 validated quire.config.ts keeps the TanStack Start, Vite, and Tailwind v4 shell hidden under .quire/.',
    descZh:
      '基于 Zod v4 校验的 quire.config.ts，将 TanStack Start、Vite 与 Tailwind v4 外壳隐藏在 .quire/ 中。',
  },
  {
    slug: 'mdx-and-ai',
    icon: BookOpen,
    titleEn: 'AI-Native Lowering',
    titleZh: 'AI 原生静态降级',
    descEn:
      'Compile every MDX page into clean GFM .md mirrors, llms.txt, llms-full.txt, and mcp-index.json with zero eval.',
    descZh:
      '无 eval 静态编译每篇 MDX 为干净的 GFM .md 镜像、llms.txt、llms-full.txt 与 mcp-index.json。',
  },
  {
    slug: 'server-and-adapters',
    icon: Cpu,
    titleEn: 'Portable L2 Runtime',
    titleZh: '可移植 L2 运行时',
    descEn:
      'One Web Fetch runtime serving Cloudflare Workers, Node.js 24+, Vercel, and Netlify with /mcp and Accept negotiation.',
    descZh: '统一的 Web Fetch 运行时，支持 Cloudflare Workers、Node.js 24+、Vercel 与 Netlify。',
  },
  {
    slug: 'cli-and-check',
    icon: ShieldCheck,
    titleEn: 'Fail-Closed Verification',
    titleZh: '确定性校验门禁',
    descEn:
      'quire check verifies frontmatter, EN/ZH-CN parity, links, anchors, AI leaks, SEO files, Pagefind, and Wrangler config.',
    descZh:
      'quire check 校验前置元数据、双语对等、链接锚点、AI 产物泄露、SEO 文件、Pagefind 与 Wrangler 配置。',
  },
];

export default function HomePage(): ReactElement {
  const locale = useQuireLocale();
  const data = useQuireData<QuireDocsData>();
  const isZh = locale.code === 'zh-cn';
  const docsBase = isZh ? '/zh-cn/docs' : '/docs';
  const llmsHref = isZh ? '/zh-cn/llms.txt' : '/llms.txt';
  const version = data.quireVersion ?? '0.1.0';
  const heroInstallCmd = 'pnpm add @judexlabs/quire react react-dom';

  return (
    <div className="flex flex-1 flex-col">
      <section className="border-b border-border bg-background">
        <div className="mx-auto flex w-full max-w-[88rem] flex-col gap-8 px-4 py-16 sm:px-6 md:py-24">
          <div className="max-w-3xl space-y-5">
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-muted-foreground tabular-nums">
              <span>{`Quire v${version}`}</span>
              <span aria-hidden="true">·</span>
              <span>{isZh ? 'MIT 代码 / CC BY 4.0 文档' : 'MIT code / CC BY 4.0 docs'}</span>
            </div>
            <h1 className="text-4xl font-semibold tracking-[-0.025em] text-balance text-foreground sm:text-5xl">
              {isZh ? '极简的 AI 原生文档引擎' : 'A minimal, AI-native documentation engine.'}
            </h1>
            <p className="max-w-2xl text-base leading-7 text-pretty text-muted-foreground sm:text-lg">
              {isZh
                ? '从零配置的 docs/ 目录出发，按需演进至双语自定义应用外壳与 Cloudflare Workers 边缘运行时。底层基于 TanStack Start、React 19、Vite 8 与 Rubric 中性 OKLCH 设计令牌，同时为人类读者与 AI Agent 输出干净、可验证的文档。'
                : 'Start with a zero-config docs/ folder and scale incrementally to a bilingual custom app shell and edge runtime on Cloudflare Workers. Powered by TanStack Start, React 19, Vite 8, and Rubric neutral OKLCH tokens for both human readers and AI agents.'}
            </p>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-3">
              <Button size="lg" render={<QuireLink href={docsBase} />} nativeButton={false}>
                {isZh ? '阅读文档' : 'Read Docs'}
                <ArrowRight aria-hidden="true" className="size-4" />
              </Button>
              <Button
                size="lg"
                variant="outline"
                render={<QuireLink href={`${docsBase}/getting-started`} />}
                nativeButton={false}
              >
                {isZh ? '快速开始' : 'Getting Started'}
              </Button>
              <Button
                size="lg"
                variant="ghost"
                render={<QuireLink href="https://github.com/judexlabs/quire" target="_blank" />}
                nativeButton={false}
              >
                GitHub
              </Button>
            </div>
          </div>

          <div className="flex w-full max-w-xl items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3.5 py-2">
            <code className="overflow-x-auto font-mono text-xs whitespace-nowrap text-foreground sm:text-sm">
              {heroInstallCmd}
            </code>
            <CopyButton
              text={heroInstallCmd}
              label={isZh ? '复制安装命令' : 'Copy install command'}
              copiedLabel={isZh ? '已复制' : 'Copied'}
              errorLabel={isZh ? '复制失败' : 'Copy failed'}
            />
          </div>
        </div>
      </section>

      <section className="border-b border-border bg-muted/20">
        <div className="mx-auto flex w-full max-w-[88rem] flex-col gap-6 px-4 py-14 sm:px-6 md:py-16">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl font-semibold tracking-[-0.02em] text-foreground">
              {isZh
                ? '三层渐进式架构（L0 / L1 / L2）'
                : 'Progressive adoption across L0, L1, and L2'}
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              {isZh
                ? '只引入当前阶段所需的复杂度。所有层级共享同一套 MDX 管线、AI 降级器与 quire check 校验器。'
                : 'Take on only the complexity you need. Every tier shares the same MDX pipeline, static Markdown lowerer, and quire check gate.'}
            </p>
          </div>

          <Tabs defaultValue="l0" className="w-full gap-4">
            <TabsList>
              {TIER_EXAMPLES.map((tier) => (
                <TabsTrigger key={tier.value} value={tier.value}>
                  {isZh ? tier.tabZh : tier.tabEn}
                </TabsTrigger>
              ))}
            </TabsList>

            {TIER_EXAMPLES.map((tier) => (
              <TabsContent key={tier.value} value={tier.value} keepMounted>
                <Card>
                  <CardHeader className="gap-2 border-b border-border pb-4">
                    <CardTitle className="text-base">{isZh ? tier.tabZh : tier.tabEn}</CardTitle>
                    <CardDescription className="max-w-3xl text-sm leading-6">
                      {isZh ? tier.summaryZh : tier.summaryEn}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-6 pt-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
                    <div className="space-y-4">
                      <div>
                        <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                          {isZh ? '安装命令' : 'Install'}
                        </p>
                        <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/50 px-3 py-1.5">
                          <code className="overflow-x-auto font-mono text-xs whitespace-nowrap text-foreground">
                            {tier.installCmd}
                          </code>
                          <CopyButton
                            text={tier.installCmd}
                            label={isZh ? '复制命令' : 'Copy command'}
                            copiedLabel={isZh ? '已复制' : 'Copied'}
                            errorLabel={isZh ? '复制失败' : 'Copy failed'}
                          />
                        </div>
                      </div>
                      <div>
                        <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                          {isZh ? '目录结构' : 'Files'}
                        </p>
                        <pre className="overflow-x-auto rounded-md border border-border bg-muted/50 p-3 font-mono text-xs leading-6 text-foreground">
                          <code>{tier.files}</code>
                        </pre>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <p className="text-xs font-medium text-muted-foreground">
                          {tier.value === 'l0'
                            ? isZh
                              ? '命令行'
                              : 'CLI workflow'
                            : 'quire.config.ts'}
                        </p>
                        <CopyButton
                          text={tier.snippet}
                          size="xs"
                          variant="ghost"
                          label={isZh ? '复制示例' : 'Copy snippet'}
                          copiedLabel={isZh ? '已复制' : 'Copied'}
                          errorLabel={isZh ? '复制失败' : 'Copy failed'}
                        />
                      </div>
                      <pre className="overflow-x-auto rounded-md border border-border bg-muted/50 p-3.5 font-mono text-xs leading-6 text-foreground">
                        <code>{tier.snippet}</code>
                      </pre>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            ))}
          </Tabs>
        </div>
      </section>

      <section className="bg-background">
        <div className="mx-auto flex w-full max-w-[88rem] flex-col gap-8 px-4 py-14 sm:px-6 md:py-16">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl font-semibold tracking-[-0.02em] text-foreground">
              {isZh ? '核心能力' : 'Built for deterministic docs portals'}
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              {isZh
                ? '本站点本身即由 Quire L2 与 Cloudflare Workers 驱动，提供实时 Markdown 协商与只读 /mcp。'
                : 'This portal is dogfooded on Quire L2 and Cloudflare Workers, serving live Markdown negotiation and a read-only /mcp endpoint.'}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <QuireLink
                  key={pillar.slug}
                  href={`${docsBase}/${pillar.slug}`}
                  className="group block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring/45 focus-visible:ring-offset-1 focus-visible:ring-offset-background"
                >
                  <Card className="h-full transition-[border-color,background-color] duration-[var(--duration-fast)] ease-[var(--ease-out)] group-hover:border-foreground/30 group-hover:bg-muted/30">
                    <CardHeader className="gap-2.5">
                      <div className="flex size-8 items-center justify-center rounded-md border border-border bg-muted/60 text-foreground">
                        <Icon aria-hidden="true" className="size-4" />
                      </div>
                      <CardTitle className="flex items-center justify-between gap-2 text-base">
                        <span>{isZh ? pillar.titleZh : pillar.titleEn}</span>
                        <ArrowRight
                          aria-hidden="true"
                          className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-[var(--duration-fast)] ease-[var(--ease-out)] group-hover:translate-x-0.5 group-hover:text-foreground"
                        />
                      </CardTitle>
                      <CardDescription className="text-sm leading-6">
                        {isZh ? pillar.descZh : pillar.descEn}
                      </CardDescription>
                    </CardHeader>
                  </Card>
                </QuireLink>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-muted/25 px-5 py-4 text-sm text-muted-foreground">
            <p>
              {isZh
                ? '为 AI Agent 准备的站点索引：访问 /llms.txt、/zh-cn/llms.txt、/docs/*.md 或 POST /mcp。'
                : 'Machine-readable entry points: inspect /llms.txt, /zh-cn/llms.txt, any /docs/*.md mirror, or POST /mcp.'}
            </p>
            <div className="flex items-center gap-4">
              <a
                href={llmsHref}
                className="font-mono text-xs text-foreground underline underline-offset-4 hover:text-muted-foreground"
              >
                {llmsHref}
              </a>
              <QuireLink
                href={`${docsBase}/mdx-and-ai`}
                className="text-xs font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
              >
                {isZh ? '查看降级机制' : 'How lowering works'}
              </QuireLink>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
