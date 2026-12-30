import { App as AntdApp, ConfigProvider } from 'antd';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ControlLayout } from './control-layout';

vi.mock('@/auth/auth-context', () => ({
  useAuth: () => ({
    user: { username: 'platformadmin', platformAdmin: true, tenantCode: 'default' },
    logout: vi.fn(),
  }),
}));

function renderControlLayout() {
  return render(
    <ConfigProvider>
      <AntdApp>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/" element={<ControlLayout />} />
          </Routes>
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  );
}

describe('ControlLayout sidebar appearance', () => {
  it('renders the sidebar and its navigation with the light palette', async () => {
    renderControlLayout();

    const sidebar = screen.getByRole('complementary');
    const menu = await screen.findByRole('menu');

    expect(sidebar).toContainElement(menu);
    expect(sidebar).toHaveClass('ant-layout-sider-light');
    expect(menu).toHaveClass('ant-menu-light');
  }, 15_000);
});
