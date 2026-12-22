import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AcceptInvitationPage } from './index';

const invitationToken = 'controlled-invitation-token';

function LoginRouteProbe() {
  const location = useLocation();
  const state = location.state as { invitationToken?: unknown } | null;
  const redirect = new URLSearchParams(location.search).get('redirect');

  return (
    <>
      <span data-testid="login-path">{location.pathname}</span>
      <span data-testid="invitation-token-forwarded">
        {state?.invitationToken === invitationToken ? 'forwarded' : 'missing'}
      </span>
      <span data-testid="general-redirect">{redirect ?? ''}</span>
    </>
  );
}

describe('AcceptInvitationPage', () => {
  it('routes an invitation link to login with its token outside the general redirect', async () => {
    render(
      <MemoryRouter initialEntries={[`/invitations/accept?token=${encodeURIComponent(invitationToken)}`]}>
        <Routes>
          <Route path="/invitations/accept" element={<AcceptInvitationPage />} />
          <Route path="/login" element={<LoginRouteProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId('login-path')).toHaveTextContent('/login');
    expect(screen.getByTestId('invitation-token-forwarded')).toHaveTextContent('forwarded');
    expect(screen.getByTestId('general-redirect')).toBeEmptyDOMElement();
    expect(screen.queryByText('企业用户名')).not.toBeInTheDocument();
    expect(screen.queryByText('登录密码')).not.toBeInTheDocument();
  });

  it('does not render the retired enterprise-credential form when the link has no token', () => {
    render(
      <MemoryRouter initialEntries={['/invitations/accept']}>
        <Routes>
          <Route path="/invitations/accept" element={<AcceptInvitationPage />} />
          <Route path="/login" element={<LoginRouteProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('此页面不会收集或提交旧的企业用户名和密码');
    expect(screen.queryByLabelText('企业用户名')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('登录密码')).not.toBeInTheDocument();
  });
});
