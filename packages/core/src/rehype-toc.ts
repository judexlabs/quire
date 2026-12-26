import type { Element, ElementContent, Root, RootContent } from 'hast';
import type { ExportNamedDeclaration, Literal, Program, Property } from 'estree';

export interface TocEntry {
  readonly depth: 2 | 3;
  readonly id: string;
  readonly text: string;
}

interface MdxjsEsmNode {
  type: 'mdxjsEsm';
  value: string;
  data: {
    estree: Program;
  };
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isTocExportNode(node: RootContent): boolean {
  if (node.type !== 'mdxjsEsm') {
    return false;
  }
  const data: unknown = Reflect.get(node, 'data');
  if (!isObjectRecord(data)) {
    return false;
  }
  const estree: unknown = data['estree'];
  if (!isObjectRecord(estree) || !Array.isArray(estree['body'])) {
    return false;
  }
  for (const statement of estree['body']) {
    if (
      isObjectRecord(statement) &&
      statement['type'] === 'ExportNamedDeclaration' &&
      isObjectRecord(statement['declaration']) &&
      statement['declaration']['type'] === 'VariableDeclaration' &&
      Array.isArray(statement['declaration']['declarations'])
    ) {
      for (const declarator of statement['declaration']['declarations']) {
        if (
          isObjectRecord(declarator) &&
          isObjectRecord(declarator['id']) &&
          declarator['id']['type'] === 'Identifier' &&
          declarator['id']['name'] === 'toc'
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

function extractText(nodes: readonly ElementContent[]): string {
  let out = '';
  for (const child of nodes) {
    if (child.type === 'text') {
      out += child.value;
    } else if (child.type === 'element') {
      out += extractText(child.children);
    }
  }
  return out.trim();
}

function collectHeadings(node: Root | Element, out: TocEntry[]): void {
  for (const child of node.children) {
    if (child.type !== 'element') {
      continue;
    }
    if (child.tagName === 'h2' || child.tagName === 'h3') {
      const rawId = child.properties['id'];
      const id = typeof rawId === 'string' && rawId.trim().length > 0 ? rawId.trim() : undefined;
      const text = extractText(child.children);
      if (id !== undefined && text.length > 0) {
        out.push({
          depth: child.tagName === 'h2' ? 2 : 3,
          id,
          text,
        });
      }
    }
    collectHeadings(child, out);
  }
}

function literalNode(value: string | number): Literal {
  return {
    type: 'Literal',
    value,
    raw: JSON.stringify(value),
  };
}

function createProperty(key: string, value: string | number): Property {
  return {
    type: 'Property',
    method: false,
    shorthand: false,
    computed: false,
    kind: 'init',
    key: { type: 'Identifier', name: key },
    value: literalNode(value),
  };
}

function createTocExportNode(entries: readonly TocEntry[]): MdxjsEsmNode {
  const declaration: ExportNamedDeclaration = {
    type: 'ExportNamedDeclaration',
    declaration: {
      type: 'VariableDeclaration',
      kind: 'const',
      declarations: [
        {
          type: 'VariableDeclarator',
          id: { type: 'Identifier', name: 'toc' },
          init: {
            type: 'ArrayExpression',
            elements: entries.map((entry) => ({
              type: 'ObjectExpression',
              properties: [
                createProperty('depth', entry.depth),
                createProperty('id', entry.id),
                createProperty('text', entry.text),
              ],
            })),
          },
        },
      ],
    },
    specifiers: [],
    source: null,
    attributes: [],
  };

  return {
    type: 'mdxjsEsm',
    value: `export const toc = ${JSON.stringify(entries)};`,
    data: {
      estree: {
        type: 'Program',
        sourceType: 'module',
        body: [declaration],
      },
    },
  };
}

/**
 * Rehype plugin exporting `toc` (H2/H3 entries with slug `id` and text) as a named ESM export.
 * Run after `rehype-slug` and before `rehype-autolink-headings`.
 */
export function rehypeToc(): (tree: Root) => void {
  return (tree: Root): void => {
    if (tree.children.some(isTocExportNode)) {
      return;
    }
    const entries: TocEntry[] = [];
    collectHeadings(tree, entries);
    const exportNode = createTocExportNode(entries);
    tree.children.push(exportNode);
  };
}
