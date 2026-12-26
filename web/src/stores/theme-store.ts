import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type NebulaThemeMode = 'system' | 'light' | 'dark';

export interface ThemeState {
  mode: NebulaThemeMode;
  compactMode: boolean;
  setMode: (mode: NebulaThemeMode) => void;
  toggleMode: () => void;
  setCompactMode: (compactMode: boolean) => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      mode: 'light',
      compactMode: false,
      setMode: (mode) => set({ mode }),
      toggleMode: () => set((state) => ({ mode: state.mode === 'dark' ? 'light' : 'dark' })),
      setCompactMode: (compactMode) => set({ compactMode }),
    }),
    { name: 'nebula-theme' },
  ),
);
