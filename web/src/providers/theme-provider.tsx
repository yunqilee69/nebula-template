import { createContext, type PropsWithChildren, useContext, useEffect } from 'react';
import { useThemeStore, type NebulaThemeMode } from '@/stores/theme-store';

const DefaultThemeModeContext = createContext<NebulaThemeMode>('light');

export function useDefaultThemeMode() {
  return useContext(DefaultThemeModeContext);
}

interface NebulaThemeProviderProps extends PropsWithChildren {
  defaultMode?: NebulaThemeMode;
}

export function NebulaThemeProvider({ defaultMode = 'light', children }: NebulaThemeProviderProps) {
  const setMode = useThemeStore((state) => state.setMode);
  const mode = useThemeStore((state) => state.mode);

  useEffect(() => {
    let hasSavedPreference = false;
    try { hasSavedPreference = localStorage.getItem('nebula-theme') !== null; } catch { /* storage can be unavailable */ }
    if (!hasSavedPreference) setMode(defaultMode);
  }, [defaultMode, mode, setMode]);

  return <DefaultThemeModeContext.Provider value={defaultMode}>{children}</DefaultThemeModeContext.Provider>;
}

export type { NebulaThemeMode };
