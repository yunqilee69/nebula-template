import type { NebulaLocale } from '@/i18n/types';
import type { NavigationLayoutCode, SidebarLayoutCode } from '@/stores/preference-store';

export interface FrontendPreferences {
  localeTag: NebulaLocale;
  themeCode: string;
  navigationLayoutCode: NavigationLayoutCode | string;
  sidebarLayoutCode: SidebarLayoutCode | string;
}

export interface FrontendThemeCatalogItem {
  themeCode: string;
  themeName: string;
  builtin?: boolean;
  themeConfig?: Record<string, unknown>;
}

export type FrontendThemeCatalog = FrontendThemeCatalogItem[] | { themes: FrontendThemeCatalogItem[] };
