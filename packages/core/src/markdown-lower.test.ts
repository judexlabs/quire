import { describe, expect, it } from 'vite-plus/test';
import { evaluateMdxEstree } from './markdown-lower-expr.ts';
import { lowerMdxToMarkdown } from './index.ts';

describe('lowerMdxToMarkdown', () => {
  it('lowers built-in components into clean Markdown with zero JSX remaining', () => {
    const source = [
      '---',
      'title: Components',
      'description: Built-in lowering test.',
      '---',
      '',
      'import { Aside, Tabs, TabItem, Steps, Card, CardGrid, Badge } from "@judexlabs/quire/theme";',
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

  it('rejects prototype-pollution JSX attributes and uses a null-prototype props map', () => {
    let observedPrototype: unknown = 'unset';
    const source =
      '<CustomProbe __proto__={{ polluted: true }} constructor="bad" prototype="bad" ok="yes" />\n';

    const result = lowerMdxToMarkdown(source, {
      data: {},
      locale: 'en',
      slug: 'proto',
      frontmatter: { title: 'Proto' },
      filePath: 'docs/proto.mdx',
      markdownRenderers: {
        CustomProbe(props) {
          observedPrototype = Object.getPrototypeOf(props);
          return typeof props['ok'] === 'string' ? props['ok'] : '';
        },
      },
    });

    expect(observedPrototype).toBeNull();
    expect(result.markdown.trim()).toBe('yes');
    expect(result.diagnostics).toHaveLength(3);
    for (const diagnostic of result.diagnostics) {
      expect(diagnostic.code).toBe('QUIRE-MDX-001');
      expect(diagnostic.severity).toBe('error');
    }
    expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
  });

  it('preserves block separators inside multi-paragraph <details> containing a fenced code block', () => {
    const source = [
      '<details>',
      '<summary>More</summary>',
      '',
      'First.',
      '',
      '```ts',
      'const x = 1;',
      '```',
      '',
      'Second.',
      '',
      '</details>',
      '',
    ].join('\n');

    const result = lowerMdxToMarkdown(source, {
      data: {},
      locale: 'en',
      slug: 'details',
      frontmatter: { title: 'Details' },
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.markdown).toBe(
      '<details><summary>More</summary>\n\nFirst.\n\n```ts\nconst x = 1;\n```\n\nSecond.\n\n</details>\n',
    );
  });

  it('fails closed on missing estree, invalid member access, BigInt literals, and RegExp literals', () => {
    const missing = evaluateMdxEstree(undefined, { data: {}, frontmatter: {} });
    expect(missing).toEqual({
      isComment: false,
      ok: false,
      reason: 'Missing ESTree payload for MDX expression.',
    });

    const source = [
      'A: {data[{}]}',
      '',
      'B: {data.__proto__}',
      '',
      "C: {'abc'.length}",
      '',
      '<Badge big={1n} regex={/abc/i} />',
      '',
    ].join('\n');

    const result = lowerMdxToMarkdown(source, {
      data: { ok: true },
      locale: 'en',
      slug: 'expr',
      frontmatter: { title: 'Expr' },
      filePath: 'docs/expr.mdx',
    });

    expect(result.diagnostics).toHaveLength(5);
    for (const diagnostic of result.diagnostics) {
      expect(diagnostic.code).toBe('QUIRE-MDX-001');
      expect(diagnostic.severity).toBe('error');
      expect(diagnostic.file).toBe('docs/expr.mdx');
    }
  });

  it('sanitizes event handlers and unsafe URL schemes on allowlisted HTML tags while keeping safe tags', () => {
    const source = [
      '<div onclick="x">Text</div>',
      '',
      '<img onError="alert(1)" src="vbscript:msgbox(1)" />',
      '',
      '<a href="javascript:alert(1)">Bad</a>',
      '',
      '<a href=" \tjava\nscript:alert(2)">Obfuscated</a>',
      '',
      '<a href="/docs/guide">Guide</a> and <kbd>⌘K</kbd>',
      '',
    ].join('\n');

    const result = lowerMdxToMarkdown(source, {
      data: {},
      locale: 'en',
      slug: 'html-sanitize',
      frontmatter: { title: 'Sanitize' },
      filePath: 'docs/html-sanitize.mdx',
    });

    expect(result.diagnostics).toHaveLength(5);
    for (const diagnostic of result.diagnostics) {
      expect(diagnostic.code).toBe('QUIRE-MDX-001');
      expect(diagnostic.severity).toBe('error');
      expect(diagnostic.file).toBe('docs/html-sanitize.mdx');
    }
    expect(result.markdown).not.toContain('onclick');
    expect(result.markdown).not.toContain('onError');
    expect(result.markdown).not.toContain('javascript:');
    expect(result.markdown).not.toContain('vbscript:');
    expect(result.markdown).toContain('<a href="/docs/guide">Guide</a>');
    expect(result.markdown).toContain('<kbd>⌘K</kbd>');
  });

  it('strips dangerous schemes from <Card href> and rejects data: on navigation/form HTML attributes', () => {
    const source = [
      '<Card title="JS Card" href="javascript:alert(1)">Body 1</Card>',
      '',
      '<Card title="Data Card" href="data:text/html,<script>alert(1)</script>">Body 2</Card>',
      '',
      '<Card title="VBS Card" href="vbscript:msgbox(1)">Body 3</Card>',
      '',
      '<a href="data:text/html,hi">DataLink</a>',
      '',
      '<a action="data:text/html,act" formaction="data:text/html,form">FormLink</a>',
      '',
      '<img src="data:image/png;base64,AAAA" alt="tiny" />',
      '',
    ].join('\n');

    const result = lowerMdxToMarkdown(source, {
      data: {},
      locale: 'en',
      slug: 'url-schemes',
      frontmatter: { title: 'URL Schemes' },
      filePath: 'docs/url-schemes.mdx',
    });

    expect(result.markdown).toContain('### JS Card');
    expect(result.markdown).toContain('### Data Card');
    expect(result.markdown).toContain('### VBS Card');
    expect(result.markdown).not.toContain('javascript:');
    expect(result.markdown).not.toContain('vbscript:');
    expect(result.markdown).not.toContain('data:text/html');
    expect(result.markdown).toContain('<img src="data:image/png;base64,AAAA" alt="tiny" />');
    expect(result.diagnostics).toHaveLength(3);
    for (const diagnostic of result.diagnostics) {
      expect(diagnostic.code).toBe('QUIRE-MDX-001');
      expect(diagnostic.severity).toBe('error');
    }
  });

  it('lowers Badge text/label props, Callout alias, and Card description prop cleanly', () => {
    const source = [
      '<Badge text="MIT" variant="note" /> <Badge label="v2" />',
      '',
      '<Callout type="warning" title="Careful">',
      'Watch out.',
      '</Callout>',
      '',
      '<Card title="CLI" description="Command line" href="/docs/cli" />',
      '',
      '<Card title="API" description="REST API" href="/docs/api">',
      'Extra body.',
      '</Card>',
      '',
    ].join('\n');

    const result = lowerMdxToMarkdown(source, {
      data: {},
      locale: 'en',
      slug: 'aliases',
      frontmatter: { title: 'Aliases' },
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.markdown).toContain('`MIT`');
    expect(result.markdown).toContain('`v2`');
    expect(result.markdown).toContain('> **Warning: Careful**');
    expect(result.markdown).toContain('> Watch out.');
    expect(result.markdown).toContain('### [CLI](/docs/cli)\n\nCommand line');
    expect(result.markdown).toContain('### [API](/docs/api)\n\nREST API\n\nExtra body.');
  });
});
