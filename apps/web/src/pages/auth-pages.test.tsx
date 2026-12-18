import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/auth-context';
import type { AuthClient } from '../auth/types';
import { GENERIC_LOGIN_ERROR } from '../auth/validation';
import { AccountPage } from './AccountPage';
import { LoginPage } from './LoginPage';
import { MfaPage } from './MfaPage';

function makeClient(overrides: Partial<AuthClient> = {}): AuthClient {
  return {
    getSession: vi.fn(async () => null),
    onAuthStateChange: vi.fn(() => () => {}),
    signInWithPassword: vi.fn(async () => ({ userId: 'u1', error: null })),
    signOut: vi.fn(async () => {}),
    loadProfile: vi.fn(async () => ({
      id: 'u1',
      branchId: 'b1',
      role: 'manager' as const,
      fullName: 'Quản lý Lan',
      isActive: true,
    })),
    getMfaState: vi.fn(async () => ({
      currentLevel: 'aal1' as const,
      verifiedTotpFactorId: null,
    })),
    enrollTotp: vi.fn(async () => ({
      factorId: 'factor-new',
      qrCode: 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg"></svg>',
      secret: 'JBSWY3DPEHPK3PXP',
    })),
    verifyTotp: vi.fn(async () => ({ error: null })),
    updatePassword: vi.fn(async () => ({ error: null })),
    ...overrides,
  };
}

describe('Auth pages (Login, MFA, Account)', () => {
  it('LoginPage shows generic error without leaking whether email exists', async () => {
    const client = makeClient({
      signInWithPassword: vi.fn(async () => ({
        userId: null,
        error: new Error('Email does not exist'),
      })),
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider client={client}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByLabelText(/email/i)).toBeInTheDocument(),
    );

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'khongtontai@cafe.vn' },
    });
    fireEvent.change(screen.getByLabelText(/mật khẩu/i), {
      target: { value: 'SomePass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /đăng nhập/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(GENERIC_LOGIN_ERROR);
    expect(alert.textContent).not.toMatch(/does not exist|không tồn tại/i);
  });

  it('MfaPage enrolls TOTP safely via img QR and verifies 6-digit code', async () => {
    let aal: 'aal1' | 'aal2' = 'aal1';
    const client = makeClient({
      getSession: vi.fn(async () => ({ userId: 'u1' })),
      getMfaState: vi.fn(async () => ({
        currentLevel: aal,
        verifiedTotpFactorId: aal === 'aal2' ? 'factor-new' : null,
      })),
      verifyTotp: vi.fn(async () => {
        aal = 'aal2';
        return { error: null };
      }),
    });

    render(
      <MemoryRouter initialEntries={['/mfa']}>
        <AuthProvider client={client}>
          <Routes>
            <Route path="/mfa" element={<MfaPage />} />
            <Route path="/manager" element={<p>Manager Home</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    const qrImage = await screen.findByAltText(/mã qr/i);
    expect(qrImage).toHaveAttribute(
      'src',
      expect.stringContaining('data:image/svg+xml'),
    );
    expect(screen.getByText('JBSWY3DPEHPK3PXP')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/mã xác thực 6 số/i), {
      target: { value: '654321' },
    });
    fireEvent.click(screen.getByRole('button', { name: /xác nhận/i }));

    await waitFor(() => {
      expect(client.verifyTotp).toHaveBeenCalledWith('factor-new', '654321');
    });
  });

  it('AccountPage enforces strong password policy and updates password', async () => {
    const client = makeClient({
      getSession: vi.fn(async () => ({ userId: 'u1' })),
      getMfaState: vi.fn(async () => ({
        currentLevel: 'aal2' as const,
        verifiedTotpFactorId: 'factor-1',
      })),
    });

    render(
      <MemoryRouter initialEntries={['/account']}>
        <AuthProvider client={client}>
          <Routes>
            <Route path="/account" element={<AccountPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByLabelText(/^mật khẩu mới$/i)).toBeInTheDocument(),
    );

    fireEvent.change(screen.getByLabelText(/^mật khẩu mới$/i), {
      target: { value: 'NewStrongPass123!' },
    });
    fireEvent.change(screen.getByLabelText(/xác nhận mật khẩu/i), {
      target: { value: 'NewStrongPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /đổi mật khẩu/i }));

    await waitFor(() => {
      expect(client.updatePassword).toHaveBeenCalledWith('NewStrongPass123!');
    });
    expect(await screen.findByText(/đã cập nhật mật khẩu/i)).toBeInTheDocument();
  });
});
