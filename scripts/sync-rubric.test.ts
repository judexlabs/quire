import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
  RUBRIC_DEFAULT_REGISTRY,
  RUBRIC_UI_ITEMS,
  compileRubricStyleCss,
  rewriteRubricImports,
  syncCoreRubricCode,
  syncRubric,
} from './sync-rubric.ts';

const tempDirs: string[] = [];

async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'quire-sync-rubric-'));
  tempDirs.push(dir);
  return dir;
}

function toUrlString(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === 'string') {
    return input;
  }
  return input instanceof URL ? input.href : input.url;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('sync-rubric helpers', () => {
  it('defaults to the public Rubric registry URL and 16 UI primitives', () => {
    expect(RUBRIC_DEFAULT_REGISTRY).toBe('https://rubric.judexlabs.com/r');
    expect(RUBRIC_UI_ITEMS).toHaveLength(16);
    expect(RUBRIC_UI_ITEMS).toContain('dialog');
    expect(RUBRIC_UI_ITEMS).toContain('tabs');
    expect(RUBRIC_UI_ITEMS).not.toContain('switch');
  });

  it('compiles style registry JSON into neutral OKLCH Tailwind CSS', () => {
    const css = compileRubricStyleCss({
      cssVars: {
        theme: { 'color-background': 'var(--background)' },
        light: { background: 'oklch(1 0 0)' },
        dark: { background: 'oklch(0.145 0 0)' },
      },
      css: {
        '@custom-variant dark (&:where(.dark, .dark *))': {},
        '@layer base': {
          'html, body': { 'overflow-x': 'clip' },
        },
        '@layer components': {
          '.rubric-prose': { 'max-width': '68ch' },
        },
      },
    });

    expect(css).toContain('@theme inline {');
    expect(css).toContain('--color-background: var(--background);');
    expect(css).toContain(':root {');
    expect(css).toContain('--background: oklch(1 0 0);');
    expect(css).toContain('.dark {');
    expect(css).toContain('--background: oklch(0.145 0 0);');
    expect(css).toContain('overflow-x: clip;');
    expect(css).toContain('.rubric-prose {');
  });

  it('rewrites Rubric @/ aliases into extension-explicit relative imports', () => {
    const source = [
      "import { cn } from '@/lib/utils';",
      "import { Button } from '@/components/ui/button';",
      "import { CopyButton } from '@/components/rubric/docs/copy-button';",
      "import { normalizeSafeDocsUrl } from '@/components/rubric/docs/search-helpers';",
      "import type { RubricHighlightResult } from '@/lib/code-tokens/types';",
    ].join('\n');

    const rewritten = rewriteRubricImports(source, 'docs/code-block.tsx', [
      'lib/utils.ts',
      'ui/button.tsx',
      'docs/copy-button.tsx',
      'docs/search-helpers.ts',
      'lib/code-tokens/types.ts',
    ]);

    expect(rewritten).toContain("from '../lib/utils.ts'");
    expect(rewritten).toContain("from '../ui/button.tsx'");
    expect(rewritten).toContain("from './copy-button.tsx'");
    expect(rewritten).toContain("from './search-helpers.ts'");
    expect(rewritten).toContain("from '../lib/code-tokens/types.ts'");
    expect(rewritten).not.toContain('@/');
  });

  it('syncs theme files from an injected fake fetcher and strips live-code-block', async () => {
    const themeRoot = await createTempDir();
    const fetchedUrls: string[] = [];

    const fixtures: Record<string, unknown> = {
      style: {
        name: 'style',
        cssVars: {
          theme: { 'color-background': 'var(--background)' },
          light: { background: 'oklch(1 0 0)' },
          dark: { background: 'oklch(0.145 0 0)' },
        },
        css: {
          '@layer base': {
            'html, body': { 'overflow-x': 'clip' },
          },
        },
      },
      utils: {
        name: 'utils',
        files: [
          {
            path: 'registry/default/lib/utils.ts',
            content: 'export function cn(...v: string[]): string { return v.join(" "); }\n',
          },
        ],
      },
      motion: {
        name: 'motion',
        files: [
          {
            path: 'registry/default/lib/motion.ts',
            content: 'export const RUBRIC_MOTION = {};\n',
          },
        ],
      },
      theme: {
        name: 'theme',
        files: [
          {
            path: 'registry/default/lib/theme.ts',
            content: 'export type ThemePreference = "light" | "dark" | "system";\n',
          },
        ],
      },
      'code-tokens': {
        name: 'code-tokens',
        files: [
          {
            path: 'registry/default/lib/code-tokens/types.ts',
            target: '@lib/code-tokens/types.ts',
            content: 'export const RUBRIC_TOKEN_KINDS = ["plain"] as const;\n',
          },
        ],
      },
      docs: {
        name: 'docs',
        files: [
          {
            path: 'registry/default/blocks/docs/steps.tsx',
            target: 'components/rubric/docs/steps.tsx',
            content:
              "import { cn } from '@/lib/utils';\nexport function Steps() { return cn('a'); }\n",
          },
          {
            path: 'registry/default/blocks/docs/live-code-block.tsx',
            target: 'components/rubric/docs/live-code-block.tsx',
            content: 'export function LiveCodeBlock() { return null; }\n',
          },
        ],
      },
    };

    for (const uiName of RUBRIC_UI_ITEMS) {
      fixtures[uiName] = {
        name: uiName,
        files: [
          {
            path: `registry/default/ui/${uiName}.tsx`,
            content: `import { cn } from '@/lib/utils';\nexport const name = '${uiName}';\nexport { cn };\n`,
          },
        ],
      };
    }

    const fakeFetch: typeof fetch = async (input) => {
      const url = toUrlString(input);
      fetchedUrls.push(url);
      const match = /\/([^/]+)\.json$/.exec(url);
      const key = match?.[1] ?? '';
      const payload = fixtures[key];
      if (payload === undefined) {
        return new Response('not found', { status: 404 });
      }
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const result = await syncRubric({
      registry: 'https://example.test/r',
      themeDir: themeRoot,
      fetcher: fakeFetch,
    });

    expect(fetchedUrls).toContain('https://example.test/r/style.json');
    expect(fetchedUrls).toContain('https://example.test/r/docs.json');
    expect(result.writtenFiles).toContain('src/styles/theme.css');
    expect(result.writtenFiles).toContain('src/docs/steps.tsx');
    expect(result.writtenFiles).not.toContain('src/docs/live-code-block.tsx');

    const stepsCode = await readFile(path.join(themeRoot, 'src/docs/steps.tsx'), 'utf8');
    expect(stepsCode).toContain("from '../lib/utils.ts'");
    const css = await readFile(path.join(themeRoot, 'src/styles/theme.css'), 'utf8');
    expect(css).toContain('--background: oklch(1 0 0);');
  });

  it('rejects leaked organization identifiers inside synced theme files', async () => {
    const themeRoot = await createTempDir();
    const fakeFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          name: 'utils',
          files: [
            {
              path: 'registry/default/lib/utils.ts',
              content: "export const bad = 'https://judexlabs.com';\n",
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );

    await expect(
      syncRubric({
        registry: 'https://example.test/r',
        themeDir: themeRoot,
        fetcher: fakeFetch,
      }),
    ).rejects.toThrow(/forbidden/i);
  });

  it('transforms code-tokens, highlight, and rehype-code into packages/core/src/rubric-code layout', async () => {
    const coreRoot = await createTempDir();
    const fixtures: Record<string, unknown> = {
      'code-tokens': {
        files: [
          {
            target: '@lib/code-tokens/types.ts',
            content:
              "export const RUBRIC_TOKEN_KINDS = ['plain', 'keyword'] as const;\nexport type RubricTokenKind = (typeof RUBRIC_TOKEN_KINDS)[number];\n",
          },
          {
            target: '@lib/code-tokens/language.ts',
            content:
              "export const RUBRIC_LANGUAGES = ['text', 'typescript'] as const;\nexport type RubricLanguageId = (typeof RUBRIC_LANGUAGES)[number];\nexport const RUBRIC_LANGUAGE_ALIASES = { ts: 'typescript' };\nexport function resolveLanguage(lang: string | undefined) { return lang ?? 'text'; }\n",
          },
        ],
      },
      highlight: {
        files: [
          {
            target: '@lib/highlight/languages.ts',
            content:
              "import type { RubricLanguageId } from '@/lib/code-tokens/language';\nexport const LANGUAGE_LOADERS = {} as Record<Exclude<RubricLanguageId, 'text'>, () => Promise<unknown>>;\n",
          },
          {
            target: '@lib/highlight/theme.ts',
            content:
              "import { RUBRIC_TOKEN_KINDS, type RubricTokenKind } from '@/lib/code-tokens/types';\nexport const RUBRIC_THEME_NAME = 'rubric';\nexport const rubricTheme = { name: RUBRIC_THEME_NAME };\nexport function kindFromColor(color: string | undefined): RubricTokenKind { return RUBRIC_TOKEN_KINDS[0]; color; }\n",
          },
          {
            target: '@lib/highlight/highlighter.ts',
            content:
              "import { RUBRIC_LANGUAGE_ALIASES, resolveLanguage, type RubricLanguageId } from '@/lib/code-tokens/language';\nimport { LANGUAGE_LOADERS } from '@/lib/highlight/languages';\nimport { kindFromColor, RUBRIC_THEME_NAME, rubricTheme } from '@/lib/highlight/theme';\nexport const MAX_HIGHLIGHT_CHARS = 100_000;\nexport async function getRubricHighlighter() { return { RUBRIC_LANGUAGE_ALIASES, resolveLanguage, LANGUAGE_LOADERS, kindFromColor, RUBRIC_THEME_NAME, rubricTheme }; }\nexport async function highlightCode() { return null; }\n",
          },
        ],
      },
      'rehype-code': {
        files: [
          {
            target: '@lib/rehype-code.ts',
            content:
              "import { RUBRIC_LANGUAGE_ALIASES } from '@/lib/code-tokens/language';\nimport { getRubricHighlighter } from '@/lib/highlight/highlighter';\nimport { kindFromColor, RUBRIC_THEME_NAME } from '@/lib/highlight/theme';\nexport function rehypeRubricCode() { return { RUBRIC_LANGUAGE_ALIASES, getRubricHighlighter, kindFromColor, RUBRIC_THEME_NAME }; }\n",
          },
        ],
      },
    };

    const fakeFetch: typeof fetch = async (input) => {
      const url = toUrlString(input);
      const key = /\/([^/]+)\.json$/.exec(url)?.[1] ?? '';
      return new Response(JSON.stringify(fixtures[key]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const written = await syncCoreRubricCode({
      registry: 'https://example.test/r',
      coreDir: coreRoot,
      fetcher: fakeFetch,
    });

    expect(written).toEqual([
      'src/rubric-code/code-tokens.ts',
      'src/rubric-code/highlight.ts',
      'src/rubric-code/rehype-code.ts',
    ]);
    const rehypeCode = await readFile(
      path.join(coreRoot, 'src/rubric-code/rehype-code.ts'),
      'utf8',
    );
    expect(rehypeCode).toContain("from './code-tokens.ts'");
    expect(rehypeCode).toContain("from './highlight.ts'");
    expect(rehypeCode).not.toContain('@/');
    const highlightCode = await readFile(
      path.join(coreRoot, 'src/rubric-code/highlight.ts'),
      'utf8',
    );
    expect(highlightCode).toContain('export const RUBRIC_THEME_NAME');
    expect(highlightCode).toContain('export async function getRubricHighlighter');
    expect(highlightCode).not.toContain('export async function highlightCode');
  });
});
