import type { Root } from 'hast';

function normalizeBasePrefix(base: string): string {
  const trimmed = base.trim().replace(/^\/+/, '').replace(/\/+$/, '');
  return trimmed.length === 0 ? '' : `/${trimmed}`;
}

/**
 * Rewrites a root-relative `href` to include the configured site `base` prefix.
 * External URLs, protocol-relative URLs, `#hash`, query-only links, relative paths,
 * and already-prefixed links are returned unchanged.
 */
export function rewriteBaseHref(href: string, base: string): string {
  const prefix = normalizeBasePrefix(base);
  if (prefix.length === 0) {
    return href;
  }
  if (!href.startsWith('/') || href.startsWith('//')) {
    return href;
  }
  if (
    href === prefix ||
    href.startsWith(`${prefix}/`) ||
    href.startsWith(`${prefix}?`) ||
    href.startsWith(`${prefix}#`)
  ) {
    return href;
  }
  if (href === '/') {
    return `${prefix}/`;
  }
  return `${prefix}${href}`;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function rewriteJsxAnchor(node: Record<string, unknown>, base: string): void {
  if (node['type'] !== 'mdxJsxFlowElement' && node['type'] !== 'mdxJsxTextElement') {
    return;
  }
  if (node['name'] !== 'a') {
    return;
  }
  const attrs = node['attributes'];
  if (!Array.isArray(attrs)) {
    return;
  }
  for (const attr of attrs) {
    if (
      isObjectRecord(attr) &&
      attr['type'] === 'mdxJsxAttribute' &&
      attr['name'] === 'href' &&
      typeof attr['value'] === 'string'
    ) {
      attr['value'] = rewriteBaseHref(attr['value'], base);
    }
  }
}

function visitNode(node: unknown, base: string): void {
  if (!isObjectRecord(node)) {
    return;
  }
  if (node['type'] === 'element' && node['tagName'] === 'a' && isObjectRecord(node['properties'])) {
    const href = node['properties']['href'];
    if (typeof href === 'string') {
      node['properties']['href'] = rewriteBaseHref(href, base);
    }
  } else {
    rewriteJsxAnchor(node, base);
  }
  const children = node['children'];
  if (Array.isArray(children)) {
    for (const child of children) {
      visitNode(child, base);
    }
  }
}

/**
 * Rehype plugin that rewrites root-relative `<a href="/...">` links for subpath deployments.
 */
export function rehypeBaseLinks(base: string): (tree: Root) => void {
  const prefix = normalizeBasePrefix(base);
  return (tree: Root): void => {
    if (prefix.length === 0) {
      return;
    }
    visitNode(tree, base);
  };
}
