import { createContext, type PropsWithChildren } from 'react';
import type { SidebarMenuTheme } from '@/providers/sidebar-theme';

interface SidebarThemeContextValue {
  readonly menuTheme: SidebarMenuTheme;
  readonly sidebarColor?: string;
}

export const SidebarThemeContext = createContext<SidebarThemeContextValue>({ menuTheme: 'light' });

export function SidebarThemeProvider({ menuTheme, sidebarColor, children }: PropsWithChildren<SidebarThemeContextValue>) {
  return (
    <SidebarThemeContext.Provider value={{ menuTheme, sidebarColor }}>
      {children}
    </SidebarThemeContext.Provider>
  );
}
