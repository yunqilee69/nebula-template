import { beforeEach, describe, expect, it } from 'vitest';
import { usePreferenceStore } from './preference-store';

describe('preference store', () => {
  beforeEach(() => {
    usePreferenceStore.setState({ navigationLayoutCode: 'side-nav', sidebarLayoutCode: 'classic-sidebar' });
  });

  it('exposes layout codes and updates both layout choices together', () => {
    usePreferenceStore.getState().setLayout('mix-nav', 'collapsed-sidebar');

    expect(usePreferenceStore.getState()).toMatchObject({
      navigationLayoutCode: 'mix-nav',
      sidebarLayoutCode: 'collapsed-sidebar',
    });
  });
});
