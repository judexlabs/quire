'use client';

import {
  BookIcon,
  BookOpenIcon,
  CircleCheckIcon,
  CodeIcon,
  FileTextIcon,
  InfoIcon,
  LaptopIcon,
  LayersIcon,
  PuzzleIcon,
  RocketIcon,
  SearchIcon,
  SettingsIcon,
  ShieldIcon,
  SunIcon,
  TerminalIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { QuireLink, type QuireLinkProps } from '../context/navigation.tsx';
import { Callout } from '../docs/callout.tsx';
import { DocsCard, DocsCardGrid, type DocsCardProps } from '../docs/card-grid.tsx';
import { CodeBlock } from '../docs/code-block.tsx';
import { DocsBadge, type DocsBadgeVariant } from '../docs/docs-badge.tsx';
import { DocsTabItem, DocsTabs, type DocsTabOption } from '../docs/docs-tabs.tsx';
import { ResponsiveTable } from '../docs/responsive-table.tsx';
import { Steps } from '../docs/steps.tsx';
import { cn } from '../lib/utils.ts';

export interface MdxBadgeProps {
  readonly text?: string;
  readonly label?: string;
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

const CARD_ICON_MAP: Readonly<Record<string, typeof RocketIcon>> = {
  rocket: RocketIcon,
  'open-book': BookOpenIcon,
  puzzle: PuzzleIcon,
  setting: SettingsIcon,
  warning: TriangleAlertIcon,
  'approve-check': CircleCheckIcon,
  magnifier: SearchIcon,
  laptop: LaptopIcon,
  document: FileTextIcon,
  sun: SunIcon,
  shield: ShieldIcon,
  terminal: TerminalIcon,
  code: CodeIcon,
  layers: LayersIcon,
  book: BookIcon,
  info: InfoIcon,
};

const WRAPPING_TABS_LIST_CLASS =
  '[&_[data-slot=tabs-list]]:h-auto [&_[data-slot=tabs-list]]:max-w-full [&_[data-slot=tabs-list]]:flex-wrap [&_[data-slot=tabs-list]]:justify-start';

function MdxBadge({
  text,
  label,
  variant = 'default',
  className,
  children,
}: MdxBadgeProps): ReactElement {
  const resolvedText =
    text ??
    label ??
    (typeof children === 'string' || typeof children === 'number' ? String(children) : '');
  return <DocsBadge text={resolvedText} variant={variant} className={className} />;
}

function resolveCardIcon(icon: string | ReactNode | undefined): ReactNode | undefined {
  if (typeof icon !== 'string') {
    return icon;
  }
  const Icon = Object.hasOwn(CARD_ICON_MAP, icon) ? CARD_ICON_MAP[icon] : undefined;
  if (Icon === undefined) {
    return undefined;
  }
  return (
    <span
      data-card-icon={icon}
      aria-hidden="true"
      className="inline-flex items-center justify-center"
    >
      <Icon className="size-4" aria-hidden="true" />
    </span>
  );
}

function MdxCard({ icon, ...rest }: Omit<DocsCardProps, 'renderLink'>): ReactElement {
  return (
    <DocsCard
      {...rest}
      icon={resolveCardIcon(icon)}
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
    <DocsTabs
      items={resolvedItems}
      defaultValue={defaultValue}
      className={cn(WRAPPING_TABS_LIST_CLASS, className)}
    >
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
