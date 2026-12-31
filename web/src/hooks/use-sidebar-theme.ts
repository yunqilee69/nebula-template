import { useContext } from 'react';
import { SidebarThemeContext } from '@/providers/sidebar-theme-context';

export function useSidebarTheme() {
  return useContext(SidebarThemeContext);
}
