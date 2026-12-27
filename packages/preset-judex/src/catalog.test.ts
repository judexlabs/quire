import { describe, expect, it } from 'vite-plus/test';
import { STATIC_ECOSYSTEM_CATALOG, validateEcosystemCatalog } from './index.ts';

describe('validateEcosystemCatalog allowlist hardening', () => {
  it('rejects blocked subdomain labels in any DNS label position', () => {
    const blockedHostA = [['cur', 'ia'].join(''), 'staging', 'judexlabs', 'com'].join('.');
    const blockedHostB = ['id', 'preview', 'judexlabs', 'com'].join('.');
    const blockedHostC = ['staging', ['cur', 'ia'].join(''), 'judexlabs', 'com'].join('.');

    for (const host of [blockedHostA, blockedHostB, blockedHostC]) {
      expect(
        validateEcosystemCatalog({
          ...STATIC_ECOSYSTEM_CATALOG,
          items: [{ ...STATIC_ECOSYSTEM_CATALOG.items[0], href: `https://${host}` }],
        }),
      ).toBeNull();
    }
  });

  it('rejects traversal, encoded dots, and private repos under github.com/judexlabs', () => {
    const privateRepos = [
      ['inquest', 'private'].join('-'),
      ['cur', 'ia'].join(''),
      ['.github', 'private'].join('-'),
      'judex',
      ['CUR', 'IA'].join(''),
      ['%63', 'ur', 'ia'].join(''),
      ['%69', 'nquest', 'private'].join('-').replace('-nquest', 'nquest'),
      ['.github', '%70rivate'].join('-'),
      [['cur', 'ia'].join(''), '.git'].join(''),
      ['%63', 'ur', 'ia', '.git'].join(''),
      [['cur', 'ia'].join(''), '.GIT'].join(''),
    ];

    for (const repo of privateRepos) {
      expect(
        validateEcosystemCatalog({
          ...STATIC_ECOSYSTEM_CATALOG,
          items: [
            {
              ...STATIC_ECOSYSTEM_CATALOG.items[0],
              repoUrl: `https://github.com/judexlabs/${repo}`,
            },
          ],
        }),
      ).toBeNull();
    }

    const traversalUrls = [
      'https://github.com/judexlabs/%2e%2e/other',
      'https://github.com/judexlabs/quire/%2e%2e/other',
      'https://github.com/judexlabs/quire/%2e/tree/main',
      'https://github.com/judexlabs/quire/blob%2fmain',
    ];
    for (const url of traversalUrls) {
      expect(
        validateEcosystemCatalog({
          ...STATIC_ECOSYSTEM_CATALOG,
          items: [{ ...STATIC_ECOSYSTEM_CATALOG.items[0], repoUrl: url }],
        }),
      ).toBeNull();
    }

    expect(
      validateEcosystemCatalog({
        ...STATIC_ECOSYSTEM_CATALOG,
        items: [
          {
            ...STATIC_ECOSYSTEM_CATALOG.items[0],
            repoUrl: 'https://github.com/judexlabs/.github/blob/release/CHARTER.md',
          },
        ],
      }),
    ).not.toBeNull();
  });
});
