import { create } from 'zustand';

interface AppState {
  initialized: boolean;
  siderCollapsed: boolean;
  siderScope: string;
  setInitialized: (initialized: boolean) => void;
  setSiderCollapsed: (collapsed: boolean) => void;
  setSiderPreference: (scope: string, collapsed: boolean) => void;
  activateSiderScope: (scope: string, initialCollapsed: boolean, forceInitialCollapsed?: boolean) => void;
}

const SIDEBAR_STORAGE_PREFIX = 'nebula-sidebar:';

export const useAppStore = create<AppState>((set) => ({
  initialized: false,
  siderCollapsed: false,
  siderScope: 'anonymous',
  setInitialized: (initialized) => set({ initialized }),
  setSiderCollapsed: (siderCollapsed) => {
    set({ siderCollapsed });
    const scope = useAppStore.getState().siderScope;
    try { localStorage.setItem(`${SIDEBAR_STORAGE_PREFIX}${scope}`, String(siderCollapsed)); } catch { /* storage can be unavailable in embedded hosts */ }
  },
  setSiderPreference: (scope, siderCollapsed) => {
    set({ siderScope: scope, siderCollapsed });
    try { localStorage.setItem(`${SIDEBAR_STORAGE_PREFIX}${scope}`, String(siderCollapsed)); } catch { /* storage can be unavailable in embedded hosts */ }
  },
  activateSiderScope: (scope, initialCollapsed, forceInitialCollapsed = false) => {
    const previous = useAppStore.getState();
    let stored: string | null = null;
    try { stored = localStorage.getItem(`${SIDEBAR_STORAGE_PREFIX}${scope}`); } catch { /* storage can be unavailable in embedded hosts */ }
    if (previous.siderScope === scope && stored !== null && !forceInitialCollapsed) return;
    const siderCollapsed = forceInitialCollapsed || (stored === null ? initialCollapsed : stored === 'true');
    set({ siderScope: scope, siderCollapsed });
    if (forceInitialCollapsed) {
      try { localStorage.setItem(`${SIDEBAR_STORAGE_PREFIX}${scope}`, 'true'); } catch { /* storage can be unavailable in embedded hosts */ }
    }
  },
}));
