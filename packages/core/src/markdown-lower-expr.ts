import type {
  Expression,
  MemberExpression,
  Pattern,
  PrivateIdentifier,
  Program,
  Super,
} from 'estree';

export const FORBIDDEN_PROPERTY_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export type StaticEvalResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly reason: string };

export interface StaticEvalScope {
  readonly data: Readonly<Record<string, unknown>>;
  readonly frontmatter: Readonly<Record<string, unknown>>;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readSafeProperty(target: Record<string, unknown>, key: string): unknown {
  if (!Object.hasOwn(target, key)) {
    return undefined;
  }
  return target[key];
}

function resolveMemberProperty(node: MemberExpression, scope: StaticEvalScope): StaticEvalResult {
  if (!node.computed) {
    if (node.property.type === 'Identifier') {
      return { ok: true, value: node.property.name };
    }
    return { ok: false, reason: 'Unsupported private identifier access.' };
  }
  if (node.property.type === 'PrivateIdentifier') {
    return { ok: false, reason: 'Unsupported private identifier access.' };
  }
  return evaluateExpression(node.property, scope);
}

function isExpressionNode(
  node: Expression | Super | PrivateIdentifier | Pattern,
): node is Expression {
  return node.type !== 'Super' && node.type !== 'PrivateIdentifier';
}

function evaluateExpression(node: Expression, scope: StaticEvalScope): StaticEvalResult {
  switch (node.type) {
    case 'Literal': {
      if ('regex' in node && node.regex !== undefined) {
        return { ok: false, reason: 'RegExp literals are not supported in static MDX lowering.' };
      }
      if ('bigint' in node && node.bigint !== undefined) {
        return { ok: false, reason: 'BigInt literals are not supported in static MDX lowering.' };
      }
      if (
        node.value !== null &&
        typeof node.value !== 'string' &&
        typeof node.value !== 'number' &&
        typeof node.value !== 'boolean'
      ) {
        return { ok: false, reason: 'Unsupported literal value in static MDX lowering.' };
      }
      return { ok: true, value: node.value };
    }
    case 'Identifier': {
      if (node.name === 'data') {
        return { ok: true, value: scope.data };
      }
      if (node.name === 'frontmatter') {
        return { ok: true, value: scope.frontmatter };
      }
      if (node.name === 'undefined') {
        return { ok: true, value: undefined };
      }
      return { ok: false, reason: `Unsupported identifier "${node.name}".` };
    }
    case 'UnaryExpression': {
      if (node.operator === '-' || node.operator === '+') {
        const inner = evaluateExpression(node.argument, scope);
        if (!inner.ok || typeof inner.value !== 'number') {
          return { ok: false, reason: `Unsupported unary expression "${node.operator}".` };
        }
        return { ok: true, value: node.operator === '-' ? -inner.value : inner.value };
      }
      return { ok: false, reason: `Unsupported unary operator "${node.operator}".` };
    }
    case 'ArrayExpression': {
      const items: unknown[] = [];
      for (const element of node.elements) {
        if (element === null) {
          items.push(null);
          continue;
        }
        if (element.type === 'SpreadElement') {
          return { ok: false, reason: 'Spread elements are not allowed in static MDX lowering.' };
        }
        const evaluated = evaluateExpression(element, scope);
        if (!evaluated.ok) {
          return evaluated;
        }
        items.push(evaluated.value);
      }
      return { ok: true, value: items };
    }
    case 'ObjectExpression': {
      const record: Record<string, unknown> = {};
      for (const property of node.properties) {
        if (property.type === 'SpreadElement') {
          return { ok: false, reason: 'Spread properties are not allowed in static MDX lowering.' };
        }
        let key: string;
        if (!property.computed && property.key.type === 'Identifier') {
          key = property.key.name;
        } else if (property.key.type === 'Literal' && typeof property.key.value === 'string') {
          key = property.key.value;
        } else if (property.key.type === 'Literal' && typeof property.key.value === 'number') {
          key = String(property.key.value);
        } else {
          return { ok: false, reason: 'Unsupported computed object key in static MDX lowering.' };
        }
        if (FORBIDDEN_PROPERTY_KEYS.has(key)) {
          return { ok: false, reason: `Forbidden property key "${key}".` };
        }
        if (!isExpressionNode(property.value)) {
          return { ok: false, reason: 'Unsupported object property value.' };
        }
        const value = evaluateExpression(property.value, scope);
        if (!value.ok) {
          return value;
        }
        record[key] = value.value;
      }
      return { ok: true, value: record };
    }
    case 'MemberExpression': {
      if (node.object.type === 'Super') {
        return { ok: false, reason: 'Unsupported super member expression.' };
      }
      const objectResult = evaluateExpression(node.object, scope);
      if (!objectResult.ok) {
        return objectResult;
      }
      const propResult = resolveMemberProperty(node, scope);
      if (!propResult.ok) {
        return propResult;
      }
      const rawKey = propResult.value;
      let propKey: string;
      if (typeof rawKey === 'string') {
        propKey = rawKey;
      } else if (
        typeof rawKey === 'number' &&
        Number.isFinite(rawKey) &&
        Math.abs(rawKey) <= Number.MAX_SAFE_INTEGER
      ) {
        propKey = String(rawKey);
      } else {
        return {
          ok: false,
          reason: 'Computed member access key must be a string or safe finite number.',
        };
      }
      if (FORBIDDEN_PROPERTY_KEYS.has(propKey)) {
        return { ok: false, reason: `Forbidden property access "${propKey}".` };
      }
      if (!isObjectRecord(objectResult.value)) {
        return {
          ok: false,
          reason: `Cannot access property "${propKey}" on a non-object value.`,
        };
      }
      return { ok: true, value: readSafeProperty(objectResult.value, propKey) };
    }
    default: {
      return {
        ok: false,
        reason: `Arbitrary JavaScript expression (${node.type}) cannot be statically lowered.`,
      };
    }
  }
}

/**
 * Statically evaluates an ESTree `Program` attached by `remark-mdx` without executing JS.
 * Supports literals, arrays, plain objects, unary +/- numbers, and safe `data.*` / `frontmatter.*` paths.
 */
export function evaluateMdxEstree(
  estree: Program | undefined,
  scope: StaticEvalScope,
): { readonly isComment: true } | ({ readonly isComment: false } & StaticEvalResult) {
  if (estree === undefined) {
    return {
      isComment: false,
      ok: false,
      reason: 'Missing ESTree payload for MDX expression.',
    };
  }
  if (estree.body.length === 0) {
    return { isComment: true };
  }
  if (estree.body.length !== 1) {
    return {
      isComment: false,
      ok: false,
      reason: 'Only single static expressions are supported in MDX lowering.',
    };
  }
  const statement = estree.body[0];
  if (statement?.type !== 'ExpressionStatement') {
    return {
      isComment: false,
      ok: false,
      reason: 'Only expression statements are supported in MDX lowering.',
    };
  }
  const result = evaluateExpression(statement.expression, scope);
  return { isComment: false, ...result };
}
