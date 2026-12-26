import { beforeEach, describe, expect, it } from 'vitest';
import { useThemeStore } from './theme-store';

describe('theme store', () => {
  beforeEach(() => useThemeStore.setState({ mode: 'light' }));

  it('supports system mode while preserving setMode compatibility', () => {
    useThemeStore.getState().setMode('system');
    expect(useThemeStore.getState().mode).toBe('system');
    useThemeStore.getState().setMode('dark');
    expect(useThemeStore.getState().mode).toBe('dark');
  });
});
