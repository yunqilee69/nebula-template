export type SidebarMenuTheme = 'light' | 'dark';
export type ResolvedSidebarMode = 'light' | 'dark';

export function resolveSidebarMenuTheme(mode: ResolvedSidebarMode): SidebarMenuTheme {
  return mode === 'dark' ? 'dark' : 'light';
}

export function resolveSidebarBackgroundColor(
  mode: ResolvedSidebarMode,
  configuredColor: string | undefined,
  lightSurface: string,
  darkSurface: string,
): string {
  if (mode === 'dark') return configuredColor || darkSurface;
  return lightSurface;
}
