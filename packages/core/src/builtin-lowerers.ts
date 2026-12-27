import { isUnsafeUrlScheme } from './markdown-lower-html.ts';
import type { MarkdownComponentRenderer } from './types.ts';

function readNonEmptyString(
  props: Readonly<Record<string, unknown>>,
  key: string,
): string | undefined {
  const value = Object.hasOwn(props, key) ? props[key] : undefined;
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function formatCalloutTitle(type: string, title: string | undefined): string {
  const label = type.charAt(0).toUpperCase() + type.slice(1).toLowerCase();
  return title !== undefined ? `**${label}: ${title}**` : `**${label}**`;
}

function convertUnorderedSteps(markdown: string): string {
  const lines = markdown.split('\n');
  let stepNumber = 0;
  let inFence = false;
  const result: string[] = [];

  for (const line of lines) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      result.push(line);
      continue;
    }
    if (!inFence && /^[-*+]\s+/.test(line)) {
      stepNumber += 1;
      result.push(line.replace(/^[-*+]\s+/, `${stepNumber}. `));
      continue;
    }
    result.push(line);
  }

  return result.join('\n');
}

const renderAside: MarkdownComponentRenderer = (props, childrenMarkdown) => {
  const type = readNonEmptyString(props, 'type') ?? 'note';
  const title = readNonEmptyString(props, 'title');
  const header = formatCalloutTitle(type, title);
  const trimmed = childrenMarkdown.trim();
  if (trimmed.length === 0) {
    return `> ${header}`;
  }
  const bodyLines = trimmed
    .split('\n')
    .map((line) => (line.trim().length === 0 ? '>' : `> ${line}`));
  return [`> ${header}`, '>', ...bodyLines].join('\n');
};

export const BUILTIN_MARKDOWN_RENDERERS: Readonly<Record<string, MarkdownComponentRenderer>> = {
  Aside: renderAside,
  Callout: renderAside,
  Badge(props, childrenMarkdown) {
    const label =
      childrenMarkdown.trim() ||
      readNonEmptyString(props, 'text') ||
      readNonEmptyString(props, 'label') ||
      '';
    return label.length > 0 ? `\`${label}\`` : '';
  },
  Card(props, childrenMarkdown) {
    const title = readNonEmptyString(props, 'title');
    const description = readNonEmptyString(props, 'description');
    const href = readNonEmptyString(props, 'href');
    const trimmed = childrenMarkdown.trim();
    const body =
      description !== undefined && trimmed.length > 0
        ? `${description}\n\n${trimmed}`
        : (description ?? trimmed);
    if (title === undefined) {
      return body;
    }
    const safeHref = href !== undefined && !isUnsafeUrlScheme(href, true) ? href : undefined;
    const heading = safeHref !== undefined ? `### [${title}](${safeHref})` : `### ${title}`;
    return body.length > 0 ? `${heading}\n\n${body}` : heading;
  },
  CardGrid(_props, childrenMarkdown) {
    return childrenMarkdown.trim();
  },
  Steps(_props, childrenMarkdown) {
    return convertUnorderedSteps(childrenMarkdown.trim());
  },
  Tabs(_props, childrenMarkdown) {
    return childrenMarkdown.trim();
  },
  TabItem(props, childrenMarkdown) {
    const label = readNonEmptyString(props, 'label') ?? 'Tab';
    const trimmed = childrenMarkdown.trim();
    return trimmed.length > 0 ? `#### ${label}\n\n${trimmed}` : `#### ${label}`;
  },
};
