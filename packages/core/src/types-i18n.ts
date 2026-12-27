export type LocalizedText = string | Readonly<Record<string, string>>;

export interface QuireUiMessages {
  readonly skipToContent?: string;
  readonly search?: string;
  readonly searchDocs?: string;
  readonly searchPlaceholder?: string;
  readonly searchEmptyPrompt?: string;
  readonly searchLoading?: string;
  readonly searchNoResults?: string;
  readonly searchUnavailable?: string;
  readonly searchClose?: string;
  readonly searchNavigateHint?: string;
  readonly searchSelectHint?: string;
  readonly searchCloseHint?: string;
  readonly navMenu?: string;
  readonly primaryNav?: string;
  readonly switchLanguage?: string;
  readonly language?: string;
  readonly switchTheme?: string;
  readonly theme?: string;
  readonly themeLight?: string;
  readonly themeDark?: string;
  readonly themeSystem?: string;
  readonly docsLabel?: string;
  readonly breadcrumb?: string;
  readonly openNavigation?: string;
  readonly closeNavigation?: string;
  readonly sidebarTitle?: string;
  readonly tocTitle?: string;
  readonly paginationNav?: string;
  readonly previous?: string;
  readonly next?: string;
  readonly editOnGitHub?: string;
  readonly copyCode?: string;
  readonly copied?: string;
  readonly copyFailed?: string;
  readonly notFoundTitle?: string;
  readonly notFoundBody?: string;
  readonly returnHome?: string;
}

export interface EditLinkConfig {
  readonly pattern: string;
  readonly label?: LocalizedText;
}
