import { resolveQuireConfig } from '@judexlabs/quire-core';
import { describe, expect, it } from 'vite-plus/test';
import { buildStaticHeadersFile, mergeHeadersContent } from './headers.ts';

describe('_headers builder and merger', () => {
  it('preserves custom user route blocks and header overrides while appending missing baseline rules', async () => {
    const config = await resolveQuireConfig(
      {
        site: { title: 'Headers Test', base: '/docs/' },
      },
      '/virtual/headers-test',
    );
    const generated = buildStaticHeadersFile(config);
    const existing = [
      '/*',
      '  X-Frame-Options: SAMEORIGIN',
      '  X-Custom: keep-me',
      '',
      '/ecosystem.json',
      '  Access-Control-Allow-Origin: *',
      '  Cache-Control: public, max-age=300',
      '',
    ].join('\n');

    const merged = mergeHeadersContent(existing, generated);
    expect(merged).toContain('X-Frame-Options: SAMEORIGIN');
    expect(merged).not.toContain('X-Frame-Options: DENY');
    expect(merged).toContain('X-Custom: keep-me');
    expect(merged).toContain('X-Content-Type-Options: nosniff');
    expect(merged).toContain('Referrer-Policy: strict-origin-when-cross-origin');
    expect(merged).toContain('/ecosystem.json');
    expect(merged).toContain('Access-Control-Allow-Origin: *');
    expect(merged).toContain('/docs/assets/*');
    expect(merged).toContain('Cache-Control: public, max-age=31536000, immutable');
  });

  it('returns generated baseline unchanged when no existing _headers file exists', async () => {
    const config = await resolveQuireConfig({ site: { title: 'Empty Headers' } }, '/virtual/empty');
    const generated = buildStaticHeadersFile(config);
    expect(mergeHeadersContent(undefined, generated)).toBe(generated);
    expect(mergeHeadersContent('   \n', generated)).toBe(generated);
  });
});
