import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { I18nKeyPicker } from './index';

describe('I18nKeyPicker', () => {
  it('lists candidates from the local baseline and returns the selected key', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<I18nKeyPicker onChange={onChange} />);

    const combobox = screen.getByRole('combobox');
    await user.click(combobox);
    await user.type(combobox, 'layout.menu.userManagement');

    const matches = await screen.findAllByText(/layout\.menu\.userManagement/);
    const option = matches.find((element) => element.classList.contains('ant-select-item-option-content'));
    expect(option).toHaveTextContent('用户管理');
    await user.click(option as HTMLElement);

    expect(onChange).toHaveBeenCalledWith('layout.menu.userManagement');
  });

  it('does not offer keys outside the configured namespaces', async () => {
    const user = userEvent.setup();
    render(<I18nKeyPicker namespaces={['layout']} />);

    const combobox = screen.getByRole('combobox');
    await user.click(combobox);
    await user.type(combobox, 'auth.roleManagement.title');

    expect(screen.queryByText(/auth\.roleManagement\.title/)).not.toBeInTheDocument();
    expect(await screen.findByText('未找到匹配词条')).toBeInTheDocument();
  });

  it('never offers backend error-code shaped keys (those are not frontend messages)', async () => {
    const user = userEvent.setup();
    render(<I18nKeyPicker />);

    const combobox = screen.getByRole('combobox');
    await user.click(combobox);
    await user.type(combobox, '10004');

    expect(screen.queryByText(/10004/)).not.toBeInTheDocument();
  });
});