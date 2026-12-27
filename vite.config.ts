import remandLintAll from '@judexlabs/remand-lint/oxlint/all' with { type: 'json' };
import { defineConfig, type UserConfig } from 'vite-plus';

const ignorePatterns = [
  'dist/**',
  'packages/*/dist/**',
  'apps/*/dist/**',
  'examples/*/dist/**',
  '.quire/**',
  '**/.quire/**',
  '.output/**',
  '.vercel/**',
  '.netlify/**',
  '.wrangler/**',
  '.tanstack/**',
  '.worktrees/**',
  '**/routeTree.gen.ts',
  '.superpowers/**',
  'docs/superpowers/**',
];

export default defineConfig({
  fmt: {
    singleQuote: true,
    semi: true,
    sortPackageJson: true,
    ignorePatterns,
  },
  lint: {
    extends: [remandLintAll as NonNullable<UserConfig['lint']>],
    jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    rules: {
      'vite-plus/prefer-vite-plus-imports': 'error',
    },
    overrides: [
      {
        files: ['packages/core/src/index.ts'],
        rules: {
          'remand-lint/max-exports-per-module': ['error', { max: 80 }],
        },
      },
      {
        files: ['packages/theme/src/index.ts'],
        rules: {
          'remand-lint/max-exports-per-module': ['error', { max: 180 }],
        },
      },
      {
        files: [
          'packages/quire/src/index.ts',
          'packages/quire/src/server.ts',
          'packages/quire/src/theme.ts',
          'packages/quire/src/core.ts',
        ],
        rules: {
          'remand-lint/max-exports-per-module': ['error', { max: 40 }],
        },
      },
      {
        files: ['packages/theme/src/ui/*.tsx'],
        rules: {
          'remand-lint/max-exports-per-module': 'off',
        },
      },
      {
        files: ['packages/preset-judex/src/index.ts', 'packages/preset-judex/src/slots/index.tsx'],
        rules: {
          'remand-lint/max-exports-per-module': ['error', { max: 25 }],
        },
      },
      {
        files: ['**/*.test.{ts,tsx}'],
        rules: {
          'remand-lint/no-double-type-assertion': 'off',
        },
      },
    ],
    ignorePatterns,
  },
  staged: {
    '*.{ts,tsx,js,jsx,mjs,json}': 'vp check --fix',
  },
  test: {
    passWithNoTests: true,
    maxWorkers: 2,
    projects: [
      {
        test: {
          name: 'core',
          environment: 'node',
          include: ['packages/core/src/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'theme',
          environment: 'jsdom',
          include: ['packages/theme/src/**/*.test.{ts,tsx}'],
        },
      },
      {
        test: {
          name: 'quire',
          environment: 'node',
          include: ['packages/quire/src/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'adapters',
          environment: 'node',
          include: ['packages/adapter-*/src/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'preset-judex',
          environment: 'jsdom',
          include: ['packages/preset-judex/src/**/*.test.{ts,tsx}'],
        },
      },
      {
        test: {
          name: 'scripts',
          environment: 'node',
          include: ['scripts/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'docs',
          environment: 'node',
          include: ['apps/docs/src/**/*.test.ts'],
        },
      },
    ],
    coverage: {
      reporter: ['text', 'html'],
    },
  },
});
