'use client';

import type { SidebarGroup, SidebarItem, TocEntry } from '@judexlabs/quire-core';
import { SquarePenIcon } from 'lucide-react';
import type { HTMLAttributes, ReactElement, ReactNode } from 'react';
import { QuireLink, useQuireNavigation } from '../context/navigation.tsx';
import { useQuireConfig, useQuireLocale, useQuireSlotOptions } from '../context/quire-context.tsx';
import { useQuireMessages } from '../context/use-quire-messages.ts';
import { useQuireSlots } from '../context/slots.tsx';
import { DocsBreadcrumbs, type DocsBreadcrumbItem } from '../docs/docs-breadcrumbs.tsx';
import { DocsLayout } from '../docs/docs-layout.tsx';
import { DocsPagination, type DocsPaginationItem } from '../docs/docs-pagination.tsx';
import { DocsSidebar, type DocsSidebarGroup, type DocsSidebarItem } from '../docs/docs-sidebar.tsx';
import { resolveLocalizedText } from '../lib/i18n.ts';
import { rewriteBaseHref, toLocalizedHref } from '../lib/url.ts';

export type DocsBreadcrumbInput = DocsBreadcrumbItem;
export type DocsPaginationLink = DocsPaginationItem;

export interface DocsArticlePageProps {
  readonly title: string;
  readonly description?: string;
  readonly slug?: string;
  readonly filePath?: string;
  readonly markdownPath?: string;
  readonly editUrl?: string;
  readonly sidebar: readonly SidebarGroup[];
  readonly toc: readonly TocEntry[];
  readonly breadcrumbs?: readonly DocsBreadcrumbItem[];
  readonly prev?: DocsPaginationItem | null;
  readonly next?: DocsPaginationItem | null;
  readonly headerActions?: ReactNode;
  readonly contentWidth?: 'prose' | 'wide';
  readonly articleMetaProps?: HTMLAttributes<HTMLElement> &
    Readonly<Record<`data-${string}`, string | undefined>>;
  readonly children: ReactNode;
}

function resolveSidebarItemHref(
  item: SidebarItem,
  docsBasePath: string,
  localeCode: string,
  config: ReturnType<typeof useQuireConfig>,
): string | undefined {
  if (item.href !== undefined) {
    return item.href;
  }
  if (item.slug === undefined) {
    return undefined;
  }
  const cleanBase = docsBasePath.replace(/\/+$/, '') || '';
  const cleanSlug = item.slug.replace(/^\/+|\/+$/g, '');
  const rawPath =
    cleanSlug.length === 0 || cleanSlug === 'index'
      ? cleanBase.length === 0
        ? '/'
        : cleanBase
      : `${cleanBase}/${cleanSlug}`;
  return toLocalizedHref(rawPath, localeCode, config);
}

function flattenSidebarItems(
  items: readonly SidebarItem[],
  docsBasePath: string,
  localeCode: string,
  defaultLocale: string,
  config: ReturnType<typeof useQuireConfig>,
  base: string,
): DocsSidebarItem[] {
  const result: DocsSidebarItem[] = [];
  for (const item of items) {
    const href = resolveSidebarItemHref(item, docsBasePath, localeCode, config);
    if (href !== undefined) {
      result.push({
        label: resolveLocalizedText(item.title, localeCode, defaultLocale),
        href: rewriteBaseHref(href, base),
      });
    }
    if (item.items !== undefined && item.items.length > 0) {
      result.push(
        ...flattenSidebarItems(item.items, docsBasePath, localeCode, defaultLocale, config, base),
      );
    }
  }
  return result;
}

/**
 * Full documentation article page combining breadcrumbs, sidebar, TOC, prev/next pagination, edit link, and slot hooks.
 */
export function DocsArticlePage({
  title,
  description,
  slug,
  filePath,
  markdownPath,
  editUrl,
  sidebar,
  toc,
  breadcrumbs,
  prev = null,
  next = null,
  headerActions,
  contentWidth,
  articleMetaProps,
  children,
}: DocsArticlePageProps): ReactElement {
  const config = useQuireConfig();
  const locale = useQuireLocale();
  const messages = useQuireMessages();
  const slotOptions = useQuireSlotOptions();
  const slots = useQuireSlots();
  const { pathname, base } = useQuireNavigation();
  const docsBasePath = config.docs?.basePath ?? '/docs';
  const editLinkConfig = config.docs?.editLink;
  const resolvedEditUrl =
    editUrl ??
    (editLinkConfig !== undefined && filePath !== undefined && filePath.length > 0
      ? editLinkConfig.pattern.replaceAll(':path', filePath.replace(/^\.?\//, ''))
      : undefined);
  const editLabel =
    editLinkConfig?.label !== undefined
      ? resolveLocalizedText(editLinkConfig.label, locale.code, locale.defaultLocale)
      : messages.editOnGitHub;

  const mappedGroups: DocsSidebarGroup[] = sidebar.map((group, index) => {
    const label = resolveLocalizedText(group.title, locale.code, locale.defaultLocale);
    return {
      id: `${index}-${label}`,
      label,
      items: flattenSidebarItems(
        group.items,
        docsBasePath,
        locale.code,
        locale.defaultLocale,
        config,
        base,
      ),
    };
  });

  const SidebarTop = slots.SidebarTop;
  const SidebarBottom = slots.SidebarBottom;
  const DocHeaderBefore = slots.DocHeaderBefore;
  const DocFooterAfter = slots.DocFooterAfter;
  const docSlotProps = {
    title,
    description,
    slug,
    filePath,
    markdownPath,
    editUrl: resolvedEditUrl,
    slotOptions,
  };

  const sidebarNode = (
    <div className="flex flex-col gap-5">
      {SidebarTop !== undefined ? <SidebarTop slotOptions={slotOptions} /> : null}
      <DocsSidebar
        groups={mappedGroups}
        ariaLabel={messages.sidebarTitle}
        currentHref={rewriteBaseHref(pathname, base)}
        renderLink={({ href, className, children: linkChildren, onClick, ...rest }) => (
          <QuireLink href={href} className={className} onClick={onClick} {...rest}>
            {linkChildren}
          </QuireLink>
        )}
      />
      {SidebarBottom !== undefined ? <SidebarBottom slotOptions={slotOptions} /> : null}
    </div>
  );

  const breadcrumbsNode = (
    <>
      {breadcrumbs !== undefined && breadcrumbs.length > 0 ? (
        <DocsBreadcrumbs
          items={breadcrumbs}
          ariaLabel={messages.breadcrumb}
          renderLink={({ href, className, children: linkChildren }) => (
            <QuireLink href={href} className={className}>
              {linkChildren}
            </QuireLink>
          )}
        />
      ) : null}
      {DocHeaderBefore !== undefined ? <DocHeaderBefore {...docSlotProps} /> : null}
    </>
  );

  const paginationNode =
    prev !== null || next !== null ? (
      <DocsPagination
        prev={prev}
        next={next}
        labels={{
          nav: messages.paginationNav,
          previous: messages.previous,
          next: messages.next,
        }}
        renderLink={({ href, rel, className, children: linkChildren }) => (
          <QuireLink href={href} rel={rel} className={className}>
            {linkChildren}
          </QuireLink>
        )}
      />
    ) : undefined;

  const hasFooterSlot = resolvedEditUrl !== undefined || DocFooterAfter !== undefined;
  const footerSlotNode = hasFooterSlot ? (
    <>
      {resolvedEditUrl !== undefined ? (
        <div className="mt-6 flex items-center">
          <a
            href={resolvedEditUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-8 items-center gap-1.5 text-[0.8125rem] text-muted-foreground transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <SquarePenIcon className="size-3.5" aria-hidden="true" />
            <span>{editLabel}</span>
          </a>
        </div>
      ) : null}
      {DocFooterAfter !== undefined ? <DocFooterAfter {...docSlotProps} /> : null}
    </>
  ) : undefined;

  return (
    <DocsLayout
      title={title}
      description={description}
      headerActions={headerActions}
      contentWidth={contentWidth}
      articleMetaProps={articleMetaProps}
      mobileHeaderTitle={messages.sidebarTitle}
      labels={{
        openNavigation: messages.openNavigation,
        closeNavigation: messages.closeNavigation,
        sidebarTitle: messages.sidebarTitle,
        tocTitle: messages.tocTitle,
      }}
      toc={toc.filter(
        (entry): entry is TocEntry & { depth: 2 | 3 } => entry.depth === 2 || entry.depth === 3,
      )}
      sidebar={sidebarNode}
      breadcrumbs={breadcrumbsNode}
      pagination={paginationNode}
      footerSlot={footerSlotNode}
    >
      {children}
    </DocsLayout>
  );
}
