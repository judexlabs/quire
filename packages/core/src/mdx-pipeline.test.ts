import { compile } from '@mdx-js/mdx';
import { describe, expect, it } from 'vite-plus/test';
import { createMdxOptions, rehypeBaseLinks, resolveQuireConfig } from './index.ts';

describe('createMdxOptions', () => {
  it('compiles fenced code into rubric-code markup with zero inline styles, exports toc, and rewrites base-prefixed links', async () => {
    const config = await resolveQuireConfig(
      {
        site: {
          title: 'MDX Pipeline',
          base: '/quire-demo/',
        },
      },
      'quire-mdx-test',
    );

    const source = [
      '---',
      'title: Demo Page',
      'description: Pipeline integration test.',
      '---',
      '',
      '## Getting Started',
      '',
      'Read the [Guide](/docs/guide), visit [Example](https://example.com), or jump to [Section](#details).',
      '',
      '```ts title="app.ts" showLineNumbers {2}',
      'const greeting = "hello";',
      'export const answer = 42;',
      '```',
      '',
      '### Details',
      '',
      'Already prefixed [Here](/quire-demo/docs/here) and protocol-relative [CDN](//cdn.example.com/a).',
      '',
    ].join('\n');

    const compiled = String(await compile(source, createMdxOptions(config)));

    expect(compiled).toContain('export const frontmatter =');
    expect(compiled).toContain('Demo Page');
    expect(compiled).toContain('export const toc =');
    expect(compiled).toContain('depth: 2');
    expect(compiled).toContain('id: "getting-started"');
    expect(compiled).toContain('text: "Getting Started"');
    expect(compiled).toContain('depth: 3');
    expect(compiled).toContain('id: "details"');

    expect(compiled).toContain('className: "rubric-code"');
    expect(compiled).toContain('className: "rc-keyword"');
    expect(compiled).toContain('"data-lang": "typescript"');
    expect(compiled).toContain('"data-title": "app.ts"');
    expect(compiled).toContain('"data-line-numbers": ""');
    expect(compiled).toContain('"data-highlighted": ""');
    expect(compiled).not.toContain('style: {');
    expect(compiled).not.toContain('style="');

    expect(compiled).toContain('className: "rubric-heading-anchor"');
    expect(compiled).toContain('children: "#"');
    expect(compiled).not.toContain('quire-heading-anchor');

    expect(compiled).toContain('"/quire-demo/docs/guide"');
    expect(compiled).toContain('"https://example.com"');
    expect(compiled).toContain('"#details"');
    expect(compiled).toContain('"/quire-demo/docs/here"');
    expect(compiled).not.toContain('"/quire-demo/quire-demo/docs/here"');
    expect(compiled).toContain('"//cdn.example.com/a"');
  });

  it('leaves root-relative links untouched when base is /', async () => {
    const config = await resolveQuireConfig(
      {
        site: { title: 'Root Base', base: '/' },
      },
      'quire-mdx-root-base',
    );

    const compiled = String(
      await compile('[Guide](/docs/guide)\n', {
        rehypePlugins: [[rehypeBaseLinks, config.site.base]],
      }),
    );

    expect(compiled).toContain('href: "/docs/guide"');
  });

  it('highlights svg fenced code blocks via the xml grammar', async () => {
    const config = await resolveQuireConfig(
      {
        site: { title: 'SVG Highlight', base: '/' },
      },
      'quire-mdx-svg',
    );

    const source = [
      '```svg',
      '<svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z" /></svg>',
      '```',
      '',
    ].join('\n');

    const compiled = String(await compile(source, createMdxOptions(config)));
    expect(compiled).toContain('"data-lang": "xml"');
    expect(compiled).toContain('className: "rc-tag"');
  });
});
