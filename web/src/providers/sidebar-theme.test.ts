import { describe, expect, it } from 'vitest';
import { resolveSidebarBackgroundColor, resolveSidebarMenuTheme } from './sidebar-theme';

describe('sidebar theme resolution', () => {
  it('uses the current theme container surface for a light appearance', () => {
    expect(resolveSidebarBackgroundColor('light', '#334455', '#ffffff', '#141414')).toBe('#ffffff');
    expect(resolveSidebarMenuTheme('light')).toBe('light');
  });

  it('uses the catalog sidebar color and dark menu for a dark appearance', () => {
    expect(resolveSidebarBackgroundColor('dark', '#1c1917', '#ffffff', '#141414')).toBe('#1c1917');
    expect(resolveSidebarMenuTheme('dark')).toBe('dark');
  });

  it('falls back to the current theme container surface when no catalog sidebar color exists', () => {
    expect(resolveSidebarBackgroundColor('dark', undefined, '#ffffff', '#141414')).toBe('#141414');
  });
});
