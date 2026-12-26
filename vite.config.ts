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
    projects: [
      {
        test: {
          name: 'core',
          environment: 'node',
          include: ['packages/core/src/**/*.test.ts'],
        },
      },
    ],
    coverage: {
      reporter: ['text', 'html'],
    },
  },
});
