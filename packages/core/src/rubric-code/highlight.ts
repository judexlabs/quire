import type { HighlighterCore, LanguageRegistration, ThemeRegistration } from 'shiki/types';
import {
  RUBRIC_LANGUAGE_ALIASES,
  RUBRIC_TOKEN_KINDS,
  resolveLanguage,
  type RubricLanguageId,
  type RubricTokenKind,
} from './code-tokens.ts';

const LANGUAGE_LOADERS: Readonly<
  Record<Exclude<RubricLanguageId, 'text'>, () => Promise<{ default: LanguageRegistration[] }>>
> = {
  bash: () => import('shiki/langs/bash.mjs'),
  css: () => import('shiki/langs/css.mjs'),
  diff: () => import('shiki/langs/diff.mjs'),
  go: () => import('shiki/langs/go.mjs'),
  html: () => import('shiki/langs/html.mjs'),
  javascript: () => import('shiki/langs/javascript.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  jsonc: () => import('shiki/langs/jsonc.mjs'),
  jsx: () => import('shiki/langs/jsx.mjs'),
  markdown: () => import('shiki/langs/markdown.mjs'),
  mdx: () => import('shiki/langs/mdx.mjs'),
  python: () => import('shiki/langs/python.mjs'),
  rust: () => import('shiki/langs/rust.mjs'),
  sql: () => import('shiki/langs/sql.mjs'),
  toml: () => import('shiki/langs/toml.mjs'),
  tsx: () => import('shiki/langs/tsx.mjs'),
  typescript: () => import('shiki/langs/typescript.mjs'),
  xml: () => import('shiki/langs/xml.mjs'),
  yaml: () => import('shiki/langs/yaml.mjs'),
};

export const RUBRIC_THEME_NAME = 'rubric';

const TOKEN_KIND_SET: ReadonlySet<string> = new Set(RUBRIC_TOKEN_KINDS);
const RUBRIC_VAR_PATTERN = /^var\(--rubric-code-([a-z]+)\)$/i;

function tokenRule(
  scope: readonly string[],
  kind: Exclude<RubricTokenKind, 'plain'>,
): { readonly scope: string[]; readonly settings: { readonly foreground: string } } {
  return {
    scope: [...scope],
    settings: {
      foreground: `var(--rubric-code-${kind})`,
    },
  };
}

export const rubricTheme: ThemeRegistration = {
  name: RUBRIC_THEME_NAME,
  type: 'light',
  fg: 'var(--rubric-code-plain)',
  bg: 'var(--rubric-code-bg)',
  settings: [
    tokenRule(['comment', 'punctuation.definition.comment'], 'comment'),
    tokenRule(
      ['keyword', 'storage', 'keyword.operator.new', 'keyword.operator.expression'],
      'keyword',
    ),
    tokenRule(['string', 'string punctuation.definition.string'], 'string'),
    tokenRule(['constant.numeric', 'constant.language'], 'number'),
    tokenRule(['entity.name.function', 'support.function'], 'function'),
    tokenRule(['entity.name.type', 'entity.name.class', 'support.type', 'support.class'], 'type'),
    tokenRule(['variable', 'variable.parameter'], 'variable'),
    tokenRule(
      ['variable.other.property', 'support.type.property-name', 'meta.object-literal.key'],
      'property',
    ),
    tokenRule(['entity.name.tag'], 'tag'),
    tokenRule(['entity.other.attribute-name'], 'attribute'),
    tokenRule(['punctuation', 'keyword.operator', 'meta.brace'], 'punctuation'),
    tokenRule(['string.regexp'], 'regexp'),
    tokenRule(['markup.inserted'], 'inserted'),
    tokenRule(['markup.deleted'], 'deleted'),
  ],
};

function isRubricTokenKind(value: string): value is RubricTokenKind {
  return TOKEN_KIND_SET.has(value);
}

/**
 * Extracts a Rubric semantic token kind from a `var(--rubric-code-<kind>)` foreground value.
 */
export function kindFromColor(color: string | undefined): RubricTokenKind {
  if (color === undefined) {
    return 'plain';
  }
  const match = RUBRIC_VAR_PATTERN.exec(color);
  const candidate = match?.[1]?.toLowerCase();
  if (candidate !== undefined && isRubricTokenKind(candidate)) {
    return candidate;
  }
  return 'plain';
}

let highlighterPromise: Promise<HighlighterCore> | undefined;
const loadedLanguages = new Map<Exclude<RubricLanguageId, 'text'>, Promise<void>>();

async function createHighlighter(): Promise<HighlighterCore> {
  const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
    import('shiki/core'),
    import('shiki/engine/javascript'),
  ]);
  return createHighlighterCore({
    themes: [rubricTheme],
    langs: [],
    engine: createJavaScriptRegexEngine(),
    langAlias: { ...RUBRIC_LANGUAGE_ALIASES },
  });
}

function ensureLanguage(
  highlighter: HighlighterCore,
  id: Exclude<RubricLanguageId, 'text'>,
): Promise<void> {
  const existing = loadedLanguages.get(id);
  if (existing !== undefined) {
    return existing;
  }
  const task = LANGUAGE_LOADERS[id]()
    .then((mod) => highlighter.loadLanguage(mod.default))
    .catch((error: unknown) => {
      loadedLanguages.delete(id);
      throw error;
    });
  loadedLanguages.set(id, task);
  return task;
}

/**
 * Returns the lazily initialized Shiki highlighter using the JS regex engine and Rubric token theme.
 */
export async function getRubricHighlighter(langs?: readonly string[]): Promise<HighlighterCore> {
  if (highlighterPromise === undefined) {
    highlighterPromise = createHighlighter().catch((error: unknown) => {
      highlighterPromise = undefined;
      throw error;
    });
  }
  const highlighter = await highlighterPromise;
  if (langs !== undefined && langs.length > 0) {
    const loads: Promise<void>[] = [];
    for (const rawLang of langs) {
      const id = resolveLanguage(rawLang);
      if (id !== 'text') {
        loads.push(ensureLanguage(highlighter, id));
      }
    }
    await Promise.all(loads);
  }
  return highlighter;
}
