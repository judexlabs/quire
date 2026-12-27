'use client';

import type { SidebarGroup, SidebarItem, TocEntry } from '@judexlabs/quire-core';
import type { ReactElement, ReactNode } from 'react';
import { QuireLink, useQuireNavigation } from '../context/navigation.tsx';
import { useQuireConfig, useQuireLocale, useQuireSlotOptions } from '../context/quire-context.tsx';
import { useQuireSlots } from '../context/slots.tsx';
import { DocsBreadcrumbs, type DocsBreadcrumbItem } from '../docs/docs-breadcrumbs.tsx';
import { DocsLayout } from '../docs/docs-layout.tsx';
import { DocsPagination, type DocsPaginationItem } from '../docs/docs-pagination.tsx';
import { DocsSidebar, type DocsSidebarGroup, type DocsSidebarItem } from '../docs/docs-sidebar.tsx';
import { rewriteBaseHref, toLocalizedHref } from '../lib/url.ts';

export type DocsBreadcrumbInput = DocsBreadcrumbItem;
export type DocsPaginationLink = DocsPaginationItem;

export interface DocsArticlePageProps {
  readonly title: string;
  readonly description?: string;
  readonly sidebar: readonly SidebarGroup[];
  readonly toc: readonly TocEntry[];
  readonly breadcrumbs?: readonly DocsBreadcrumbItem[];
  readonly prev?: DocsPaginationItem | null;
  readonly next?: DocsPaginationItem | null;
  readonly headerActions?: ReactNode;
  readonly contentWidth?: 'prose' | 'wide';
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
  config: ReturnType<typeof useQuireConfig>,
): DocsSidebarItem[] {
  const result: DocsSidebarItem[] = [];
  for (const item of items) {
    const href = resolveSidebarItemHref(item, docsBasePath, localeCode, config);
    if (href !== undefined) {
      result.push({ label: item.title, href: rewriteBaseHref(href, config.site.base) });
    }
    if (item.items !== undefined && item.items.length > 0) {
      result.push(...flattenSidebarItems(item.items, docsBasePath, localeCode, config));
    }
  }
  return result;
}

/**
 * Full documentation article page combining breadcrumbs, sidebar, TOC, prev/next pagination, and slot hooks.
 */
export function DocsArticlePage({
  title,
  description,
  sidebar,
  toc,
  breadcrumbs,
  prev = null,
  next = null,
  headerActions,
  contentWidth,
  children,
}: DocsArticlePageProps): ReactElement {
  const config = useQuireConfig();
  const locale = useQuireLocale();
  const slotOptions = useQuireSlotOptions();
  const slots = useQuireSlots();
  const { pathname, base } = useQuireNavigation();
  const docsBasePath = config.docs?.basePath ?? '/docs';

  const mappedGroups: DocsSidebarGroup[] = sidebar.map((group, index) => ({
    id: `${index}-${group.title}`,
    label: group.title,
    items: flattenSidebarItems(group.items, docsBasePath, locale.code, config),
  }));

  const SidebarTop = slots.SidebarTop;
  const SidebarBottom = slots.SidebarBottom;
  const DocHeaderBefore = slots.DocHeaderBefore;
  const DocFooterAfter = slots.DocFooterAfter;

  const sidebarNode = (
    <div className="flex flex-col gap-5">
      {SidebarTop !== undefined ? <SidebarTop slotOptions={slotOptions} /> : null}
      <DocsSidebar
        groups={mappedGroups}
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
          renderLink={({ href, className, children: linkChildren }) => (
            <QuireLink href={href} className={className}>
              {linkChildren}
            </QuireLink>
          )}
        />
      ) : null}
      {DocHeaderBefore !== undefined ? (
        <DocHeaderBefore title={title} description={description} slotOptions={slotOptions} />
      ) : null}
    </>
  );

  const paginationNode =
    prev !== null || next !== null ? (
      <DocsPagination
        prev={prev}
        next={next}
        renderLink={({ href, rel, className, children: linkChildren }) => (
          <QuireLink href={href} rel={rel} className={className}>
            {linkChildren}
          </QuireLink>
        )}
      />
    ) : undefined;

  return (
    <DocsLayout
      title={title}
      description={description}
      headerActions={headerActions}
      contentWidth={contentWidth}
      toc={toc.filter(
        (entry): entry is TocEntry & { depth: 2 | 3 } => entry.depth === 2 || entry.depth === 3,
      )}
      sidebar={sidebarNode}
      breadcrumbs={breadcrumbsNode}
      pagination={paginationNode}
      footerSlot={
        DocFooterAfter !== undefined ? (
          <DocFooterAfter title={title} description={description} slotOptions={slotOptions} />
        ) : undefined
      }
      mobileSheetTopSlot={
        SidebarTop !== undefined ? <SidebarTop slotOptions={slotOptions} /> : undefined
      }
      mobileSheetFooterSlot={
        SidebarBottom !== undefined ? <SidebarBottom slotOptions={slotOptions} /> : undefined
      }
    >
      {children}
    </DocsLayout>
  );
}
