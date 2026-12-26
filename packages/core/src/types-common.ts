export interface HeadTag {
  readonly tag: string;
  readonly attrs?: Readonly<Record<string, string | boolean>>;
  readonly children?: string;
}

export interface NavItem {
  readonly label: string;
  readonly href: string;
  readonly external?: boolean;
  readonly match?: 'exact' | 'prefix';
}

export interface FooterConfig {
  readonly copyright?: string;
  readonly columns?: readonly {
    readonly heading: string;
    readonly links: readonly {
      readonly label: string;
      readonly href: string;
      readonly external?: boolean;
    }[];
  }[];
  readonly links?: readonly {
    readonly label: string;
    readonly href: string;
    readonly external?: boolean;
  }[];
  readonly note?: string;
}

export interface PortalLink {
  readonly title: string;
  readonly url: string;
  readonly description?: string;
}

export interface RedirectRule {
  readonly from: string;
  readonly to: string;
  readonly status?: 301 | 302 | 307 | 308;
}

export interface LocaleConfig {
  readonly label: string;
  readonly lang?: string;
  readonly dir?: string;
  readonly direction?: 'ltr' | 'rtl';
  readonly description?: string;
}
