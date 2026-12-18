import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './auth-context';
import type { AuthClient, AuthProfile, AuthStateChangeCallback } from './types';
import { GENERIC_LOGIN_ERROR, SESSION_EXPIRED_MESSAGE } from './validation';

function createStubAuthClient(overrides: Partial<AuthClient> = {}) {
  let stateChangeCb: AuthStateChangeCallback | null = null;

  const client: AuthClient = {
    getSession: vi.fn(async () => null),
    onAuthStateChange: vi.fn((cb: AuthStateChangeCallback) => {
      stateChangeCb = cb;
      return () => {
        stateChangeCb = null;
      };
    }),
    signInWithPassword: vi.fn(async () => ({
      userId: 'user-1',
      error: null,
    })),
    signOut: vi.fn(async () => {}),
    loadProfile: vi.fn(async (): Promise<AuthProfile | null> => ({
      id: 'user-1',
      branchId: 'branch-1',
      role: 'staff',
      fullName: 'Nhân viên A',
      isActive: true,
    })),
    getMfaState: vi.fn(async () => ({
      currentLevel: 'aal1' as const,
      verifiedTotpFactorId: null,
    })),
    enrollTotp: vi.fn(async () => ({
      factorId: 'factor-new',
      qrCode: 'data:image/svg+xml;utf-8,<svg></svg>',
      secret: 'JBSWY3DPEHPK3PXP',
    })),
    verifyTotp: vi.fn(async () => ({ error: null })),
    updatePassword: vi.fn(async () => ({ error: null })),
    ...overrides,
  };

  return {
    client,
    emitAuthEvent: (event: string, hasSession: boolean) => {
      stateChangeCb?.(event, hasSession ? { userId: 'user-1' } : null);
    },
  };
}

function AuthHarness() {
  const auth = useAuth();

  return (
    <div>
      <p data-testid="status">{auth.state.status}</p>
      <p data-testid="role">{auth.state.profile?.role ?? 'none'}</p>
      <p data-testid="expired">{auth.state.sessionExpiredMessage ?? ''}</p>
      <button
        type="button"
        onClick={async () => {
          const res = await auth.signIn('user@cafe.vn', 'WrongPass123!');
          const el = document.getElementById('login-result');
          if (el) el.textContent = res.ok ? 'ok' : res.error;
        }}
      >
        Login
      </button>
      <button
        type="button"
        onClick={async () => {
          const res = await auth.verifyTotp('factor-1', '123456');
          const el = document.getElementById('mfa-result');
          if (el) el.textContent = res.ok ? 'verified' : res.error;
        }}
      >
        Verify MFA
      </button>
      <button type="button" onClick={() => void auth.signOut()}>
        Logout
      </button>
      <p id="login-result" />
      <p id="mfa-result" />
    </div>
  );
}

describe('AuthProvider', () => {
  it('returns generic login error when email does not exist or credentials are wrong', async () => {
    const { client } = createStubAuthClient({
      signInWithPassword: vi.fn(async () => ({
        userId: null,
        error: new Error('User not found in auth.users'),
      })),
    });

    render(
      <AuthProvider client={client}>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    fireEvent.click(screen.getByRole('button', { name: 'Login' }));

    await waitFor(() =>
      expect(document.getElementById('login-result')).toHaveTextContent(GENERIC_LOGIN_ERROR),
    );
    expect(document.getElementById('login-result')?.textContent).not.toMatch(/not found/i);
  });

  it('signs out and returns generic error when account is inactive (is_active=false)', async () => {
    const { client } = createStubAuthClient({
      loadProfile: vi.fn(async () => ({
        id: 'user-1',
        branchId: 'branch-1',
        role: 'staff' as const,
        fullName: 'Locked User',
        isActive: false,
      })),
    });

    render(
      <AuthProvider client={client}>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    fireEvent.click(screen.getByRole('button', { name: 'Login' }));

    await waitFor(() =>
      expect(document.getElementById('login-result')).toHaveTextContent(GENERIC_LOGIN_ERROR),
    );
    expect(client.signOut).toHaveBeenCalled();
    expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
  });

  it('authenticates staff directly without requiring MFA', async () => {
    const { client } = createStubAuthClient();

    render(
      <AuthProvider client={client}>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    fireEvent.click(screen.getByRole('button', { name: 'Login' }));

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    expect(screen.getByTestId('role')).toHaveTextContent('staff');
  });

  it('forces manager without TOTP factor into mfa_enroll state', async () => {
    const { client } = createStubAuthClient({
      loadProfile: vi.fn(async () => ({
        id: 'mgr-1',
        branchId: 'branch-1',
        role: 'manager' as const,
        fullName: 'Quản lý A',
        isActive: true,
      })),
      getMfaState: vi.fn(async () => ({
        currentLevel: 'aal1' as const,
        verifiedTotpFactorId: null,
      })),
    });

    render(
      <AuthProvider client={client}>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    fireEvent.click(screen.getByRole('button', { name: 'Login' }));

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('mfa_enroll'));
  });

  it('forces admin with verified TOTP at aal1 into mfa_verify and authenticates after verification', async () => {
    let mfaLevel: 'aal1' | 'aal2' = 'aal1';
    const { client } = createStubAuthClient({
      loadProfile: vi.fn(async () => ({
        id: 'adm-1',
        branchId: null,
        role: 'admin' as const,
        fullName: 'Chủ quán',
        isActive: true,
      })),
      getMfaState: vi.fn(async () => ({
        currentLevel: mfaLevel,
        verifiedTotpFactorId: 'factor-1',
      })),
      verifyTotp: vi.fn(async () => {
        mfaLevel = 'aal2';
        return { error: null };
      }),
    });

    render(
      <AuthProvider client={client}>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    fireEvent.click(screen.getByRole('button', { name: 'Login' }));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('mfa_verify'));

    fireEvent.click(screen.getByRole('button', { name: 'Verify MFA' }));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
  });

  it('sets session expired message on unexpected SIGNED_OUT, but not on explicit logout', async () => {
    const { client, emitAuthEvent } = createStubAuthClient({
      getSession: vi.fn(async () => ({ userId: 'user-1' })),
    });

    render(
      <AuthProvider client={client}>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));

    act(() => {
      emitAuthEvent('SIGNED_OUT', false);
    });

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    expect(screen.getByTestId('expired')).toHaveTextContent(SESSION_EXPIRED_MESSAGE);

    // Log back in and perform explicit logout
    fireEvent.click(screen.getByRole('button', { name: 'Login' }));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));

    fireEvent.click(screen.getByRole('button', { name: 'Logout' }));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    expect(screen.getByTestId('expired')).toHaveTextContent('');
  });
});
