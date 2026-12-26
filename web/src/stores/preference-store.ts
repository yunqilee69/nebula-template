import { create } from 'zustand';
import type { FrontendPreferences, FrontendThemeCatalogItem } from '@/types/frontend-preferences';
import { useLocaleStore } from '@/stores/locale-store';

export type NavigationLayoutCode = 'side-nav' | 'top-nav' | 'mix-nav';
export type SidebarLayoutCode = 'classic-sidebar' | 'double-sidebar' | 'collapsed-sidebar';

interface PreferenceState {
  themeCode: string;
  navigationLayoutCode: NavigationLayoutCode;
  sidebarLayoutCode: SidebarLayoutCode;
  catalog: FrontendThemeCatalogItem[];
  remoteLoad: { scope: string; status: 'ready' | 'failed' } | null;
  setThemeCode: (themeCode: string) => void;
  setLayout: (navigationLayoutCode: NavigationLayoutCode, sidebarLayoutCode: SidebarLayoutCode) => void;
}

export const usePreferenceStore = create<PreferenceState>((set) => ({
  themeCode: 'nebula',
  navigationLayoutCode: 'side-nav',
  sidebarLayoutCode: 'classic-sidebar',
  catalog: [],
  remoteLoad: null,
  setThemeCode: (themeCode) => set({ themeCode }),
  setLayout: (navigationLayoutCode, sidebarLayoutCode) => set({ navigationLayoutCode, sidebarLayoutCode }),
}));

export function applyFrontendPreferences(saved: FrontendPreferences, catalog: FrontendThemeCatalogItem[]) {
  const themeCode = catalog.some((entry) => entry.themeCode === saved.themeCode)
    ? saved.themeCode : catalog[0]?.themeCode ?? 'nebula';
  const navigationLayoutCode = saved.navigationLayoutCode === 'top-nav' || saved.navigationLayoutCode === 'mix-nav'
    ? saved.navigationLayoutCode : 'side-nav';
  const sidebarLayoutCode = saved.sidebarLayoutCode === 'double-sidebar' || saved.sidebarLayoutCode === 'collapsed-sidebar'
    ? saved.sidebarLayoutCode : 'classic-sidebar';
  usePreferenceStore.setState({ themeCode, navigationLayoutCode, sidebarLayoutCode });
  useLocaleStore.getState().setLocale(saved.localeTag === 'en-US' ? 'en-US' : 'zh-CN');
}
