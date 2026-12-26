import { describe, expect, it } from 'vite-plus/test';
import { lowerMdxToMarkdown } from './index.ts';

describe('lowerMdxToMarkdown', () => {
  it('lowers built-in components into clean Markdown with zero JSX remaining', () => {
    const source = [
      '---',
      'title: Components',
      'description: Built-in lowering test.',
      '---',
      '',
      'import { Aside, Tabs, TabItem, Steps, Card, CardGrid, Badge } from "@judexlabs/quire-theme";',
      '',
      '<Badge>New</Badge>',
      '',
      '<Aside type="tip" title="Pro Tip">',
      'Hi there.',
      '</Aside>',
      '',
      '<Tabs>',
      '<TabItem label="npm">',
      '',
      '```bash',
      'npm install pkg',
      '```',
      '',
      '</TabItem>',
      '<TabItem label="pnpm">',
      '',
      '```bash',
      'pnpm add pkg',
      '```',
      '',
      '</TabItem>',
      '</Tabs>',
      '',
      '<Steps>',
      '',
      '- Install dependencies',
      '- Run the build',
      '',
      '</Steps>',
      '',
      '<CardGrid>',
      '<Card title="Quick Start" href="/docs/quick-start">',
      'Start fast.',
      '</Card>',
      '</CardGrid>',
      '',
    ].join('\n');

    const result = lowerMdxToMarkdown(source, {
      data: {},
      locale: 'en',
      slug: 'components',
      frontmatter: { title: 'Components' },
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.markdown).not.toContain('import {');
    expect(result.markdown).not.toContain('<Aside');
    expect(result.markdown).not.toContain('<Tabs');
    expect(result.markdown).not.toContain('<TabItem');
    expect(result.markdown).not.toContain('<Steps');
    expect(result.markdown).not.toContain('<Card');
    expect(result.markdown).not.toContain('<Badge');
    expect(result.markdown).toContain('`New`');
    expect(result.markdown).toContain('> **Tip: Pro Tip**');
    expect(result.markdown).toContain('> Hi there.');
    expect(result.markdown).toContain('#### npm');
    expect(result.markdown).toContain('npm install pkg');
    expect(result.markdown).toContain('#### pnpm');
    expect(result.markdown).toContain('1. Install dependencies');
    expect(result.markdown).toContain('2. Run the build');
    expect(result.markdown).toContain('### [Quick Start](/docs/quick-start)');
    expect(result.markdown).toContain('Start fast.');
  });

  it('invokes custom markdownRenderers with parsed literal/JSON props and ctx.data', () => {
    const source = [
      'export const ignored = 123;',
      '',
      "<RuleIndexTable count={3} columns={['a', 'b']} enabled={true} version={data.cliVersion} />",
      '',
    ].join('\n');

    const result = lowerMdxToMarkdown(source, {
      data: { cliVersion: '2.4.0' },
      locale: 'en',
      slug: 'rules',
      frontmatter: { title: 'Rules' },
      markdownRenderers: {
        RuleIndexTable(props, _children, ctx) {
          const cols = Array.isArray(props['columns']) ? props['columns'].join(' | ') : '';
          return `Rules(${String(props['count'])}) v${String(props['version'])} [${String(props['enabled'])}] ${ctx.locale}: ${cols}`;
        },
      },
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.markdown).not.toContain('export const ignored');
    expect(result.markdown).toContain('Rules(3) v2.4.0 [true] en: a | b');
  });

  it('resolves {data.*} and {frontmatter.*} statically and strips JSX comments', () => {
    const source = [
      '{/* internal note */}',
      'CLI {data.cliVersion} for {frontmatter.title}.',
      '',
    ].join('\n');

    const result = lowerMdxToMarkdown(source, {
      data: { cliVersion: '1.2.3' },
      locale: 'en',
      slug: 'intro',
      frontmatter: { title: 'Quire Guide' },
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.markdown).not.toContain('internal note');
    expect(result.markdown.trim()).toBe('CLI 1.2.3 for Quire Guide.');
  });

  it('preserves JSX inside fenced code blocks and allows lowercase documentation HTML tags', () => {
    const source = [
      'Press <kbd>⌘K</kbd> to search.<br />',
      '',
      '<details><summary>More</summary>Hidden text.</details>',
      '',
      '<table><thead><tr><th>Key</th></tr></thead><tbody><tr><td>Value</td></tr></tbody></table>',
      '',
      '```mdx',
      '<Aside type="note">Kept verbatim</Aside>',
      '<UnknownWidget />',
      '{1 + 2}',
      '```',
      '',
    ].join('\n');

    const result = lowerMdxToMarkdown(source, {
      data: {},
      locale: 'en',
      slug: 'html',
      frontmatter: { title: 'HTML' },
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.markdown).toContain('<kbd>⌘K</kbd>');
    expect(result.markdown).toContain('<br />');
    expect(result.markdown).toContain('<details><summary>More</summary>Hidden text.</details>');
    expect(result.markdown).toContain(
      '<table><thead><tr><th>Key</th></tr></thead><tbody><tr><td>Value</td></tr></tbody></table>',
    );
    expect(result.markdown).toContain('<Aside type="note">Kept verbatim</Aside>');
    expect(result.markdown).toContain('<UnknownWidget />');
    expect(result.markdown).toContain('{1 + 2}');
  });

  it('fails closed with QUIRE-MDX-001 on unregistered PascalCase JSX, disallowed HTML, and arbitrary JS expressions', () => {
    const source = [
      '<UnknownWidget />',
      '',
      '<script>alert(1)</script>',
      '',
      'Result: {1 + 2}',
      '',
      '<Aside type="note" {...spreadProps}>Oops</Aside>',
      '',
    ].join('\n');

    const result = lowerMdxToMarkdown(source, {
      data: {},
      locale: 'en',
      slug: 'invalid',
      frontmatter: { title: 'Invalid' },
      filePath: 'docs/invalid.mdx',
    });

    expect(result.diagnostics.length).toBeGreaterThanOrEqual(4);
    for (const diagnostic of result.diagnostics) {
      expect(diagnostic.code).toBe('QUIRE-MDX-001');
      expect(diagnostic.severity).toBe('error');
      expect(diagnostic.file).toBe('docs/invalid.mdx');
    }
    expect(result.markdown).not.toContain('<script>');
  });
});
