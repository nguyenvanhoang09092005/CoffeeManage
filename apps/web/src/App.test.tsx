import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type { AuthClient } from './auth/types';

const unauthClient: AuthClient = {
  getSession: vi.fn(async () => null),
  onAuthStateChange: vi.fn(() => () => {}),
  signInWithPassword: vi.fn(async () => ({ userId: null, error: new Error('nope') })),
  signOut: vi.fn(async () => {}),
  loadProfile: vi.fn(async () => null),
  getMfaState: vi.fn(async () => ({ currentLevel: null, verifiedTotpFactorId: null })),
  enrollTotp: vi.fn(async () => ({
    factorId: 'f',
    qrCode: 'data:image/svg+xml;utf-8,<svg></svg>',
    secret: 'S',
  })),
  verifyTotp: vi.fn(async () => ({ error: null })),
  updatePassword: vi.fn(async () => ({ error: null })),
};

describe('App', () => {
  it('renders Vietnamese login screen for unauthenticated users', async () => {
    render(<App appEnv="development" authClient={unauthClient} />);

    expect(
      await screen.findByRole('heading', { name: /quản lý quán cà phê/i }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: /đăng nhập/i }),
    ).toBeInTheDocument();
  });
});
