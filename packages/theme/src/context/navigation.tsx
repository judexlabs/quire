'use client';

import {
  createContext,
  useContext,
  useMemo,
  type ComponentPropsWithoutRef,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import { isExternalHref, normalizeBase, rewriteBaseHref } from '../lib/url.ts';

export interface QuireLinkProps extends Omit<ComponentPropsWithoutRef<'a'>, 'href'> {
  readonly href: string;
}

export interface QuireNavigationValue {
  readonly Link: ComponentType<QuireLinkProps>;
  readonly pathname: string;
  readonly navigate: (href: string) => void;
  readonly base: string;
}

export interface QuireNavigationProviderProps {
  readonly children: ReactNode;
  readonly Link?: ComponentType<QuireLinkProps>;
  readonly pathname?: string;
  readonly navigate?: (href: string) => void;
  readonly base?: string;
}

function DefaultAnchorLink({ href, children, ...rest }: QuireLinkProps): ReactElement {
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  );
}

function defaultNavigate(href: string): void {
  if (typeof window !== 'undefined') {
    window.location.assign(href);
  }
}

function readDefaultPathname(): string {
  if (typeof window !== 'undefined') {
    return window.location.pathname;
  }
  return '/';
}

const DEFAULT_NAVIGATION: QuireNavigationValue = {
  Link: DefaultAnchorLink,
  pathname: '/',
  navigate: defaultNavigate,
  base: '/',
};

const QuireNavigationContext = createContext<QuireNavigationValue>(DEFAULT_NAVIGATION);

/**
 * Provides router-agnostic `Link`, `pathname`, `navigate`, and normalized subpath `base` to theme components.
 */
export function QuireNavigationProvider({
  children,
  Link = DefaultAnchorLink,
  pathname,
  navigate,
  base = '/',
}: QuireNavigationProviderProps): ReactElement {
  const normalizedBase = normalizeBase(base);
  const resolvedPathname = pathname ?? readDefaultPathname();
  const value = useMemo<QuireNavigationValue>(
    () => ({
      Link,
      pathname: resolvedPathname,
      navigate: navigate ?? defaultNavigate,
      base: normalizedBase,
    }),
    [Link, resolvedPathname, navigate, normalizedBase],
  );

  return (
    <QuireNavigationContext.Provider value={value}>{children}</QuireNavigationContext.Provider>
  );
}

/**
 * Returns the active router-agnostic navigation contract from `QuireNavigationProvider`.
 */
export function useQuireNavigation(): QuireNavigationValue {
  return useContext(QuireNavigationContext);
}

/**
 * Renders external URLs with a plain `<a>` and internal root-relative hrefs through the injected `Link` with `base` prefixing.
 */
export function QuireLink({ href, rel, target, children, ...rest }: QuireLinkProps): ReactElement {
  const { Link, base } = useQuireNavigation();
  const resolvedRel = target === '_blank' ? (rel ?? 'noopener noreferrer') : rel;

  if (isExternalHref(href)) {
    return (
      <a href={href} target={target} rel={resolvedRel} {...rest}>
        {children}
      </a>
    );
  }

  if (href.startsWith('#') || href.startsWith('?')) {
    return (
      <a href={href} rel={resolvedRel} target={target} {...rest}>
        {children}
      </a>
    );
  }

  const resolvedHref = rewriteBaseHref(href, base);
  return (
    <Link href={resolvedHref} rel={resolvedRel} target={target} {...rest}>
      {children}
    </Link>
  );
}
