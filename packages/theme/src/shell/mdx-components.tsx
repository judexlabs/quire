'use client';

import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { QuireLink, type QuireLinkProps } from '../context/navigation.tsx';
import { Callout } from '../docs/callout.tsx';
import { DocsCard, DocsCardGrid, type DocsCardProps } from '../docs/card-grid.tsx';
import { CodeBlock } from '../docs/code-block.tsx';
import { DocsBadge, type DocsBadgeVariant } from '../docs/docs-badge.tsx';
import { DocsTabItem, DocsTabs, type DocsTabOption } from '../docs/docs-tabs.tsx';
import { ResponsiveTable } from '../docs/responsive-table.tsx';
import { Steps } from '../docs/steps.tsx';

export interface MdxBadgeProps {
  readonly text?: string;
  readonly variant?: DocsBadgeVariant;
  readonly className?: string;
  readonly children?: ReactNode;
}

export interface MdxTabItemProps {
  readonly value?: string;
  readonly label?: string;
  readonly className?: string;
  readonly children?: ReactNode;
}

export interface MdxTabsProps {
  readonly items?: readonly DocsTabOption[];
  readonly defaultValue?: string;
  readonly className?: string;
  readonly children?: ReactNode;
}

function MdxBadge({ text, variant = 'default', className, children }: MdxBadgeProps): ReactElement {
  const resolvedText =
    text ?? (typeof children === 'string' || typeof children === 'number' ? String(children) : '');
  return <DocsBadge text={resolvedText} variant={variant} className={className} />;
}

function MdxCard(props: Omit<DocsCardProps, 'renderLink'>): ReactElement {
  return (
    <DocsCard
      {...props}
      renderLink={({ href, className, children }) => (
        <QuireLink href={href} className={className}>
          {children}
        </QuireLink>
      )}
    />
  );
}

function MdxTabItem({ value, label, className, children }: MdxTabItemProps): ReactElement {
  const resolvedValue = value ?? label ?? '';
  return (
    <DocsTabItem value={resolvedValue} className={className}>
      {children}
    </DocsTabItem>
  );
}

function deriveTabOptions(children: ReactNode): DocsTabOption[] {
  const options: DocsTabOption[] = [];
  for (const child of Children.toArray(children)) {
    if (!isValidElement<MdxTabItemProps>(child)) {
      continue;
    }
    const rawValue = child.props.value ?? child.props.label;
    if (rawValue === undefined || rawValue.length === 0) {
      continue;
    }
    options.push({
      value: rawValue,
      label: child.props.label ?? rawValue,
    });
  }
  return options;
}

function MdxTabs({ items, defaultValue, className, children }: MdxTabsProps): ReactElement {
  const resolvedItems = items ?? deriveTabOptions(children);
  return (
    <DocsTabs items={resolvedItems} defaultValue={defaultValue} className={className}>
      {children}
    </DocsTabs>
  );
}

function MdxAnchor(props: QuireLinkProps): ReactElement {
  return <QuireLink {...props} />;
}

export const DEFAULT_MDX_COMPONENTS = {
  Aside: Callout,
  Callout,
  Badge: MdxBadge,
  Card: MdxCard,
  CardGrid: DocsCardGrid,
  Steps,
  Tabs: MdxTabs,
  TabItem: MdxTabItem,
  pre: CodeBlock,
  table: ResponsiveTable,
  a: MdxAnchor,
} as const;

export type QuireMdxComponents = typeof DEFAULT_MDX_COMPONENTS;
