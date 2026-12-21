import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AppShellRouter } from '../App';
import type { AppRole, AssuranceLevel, AuthClient } from '../auth/types';

function createRoleClient(options: {
  authenticated: boolean;
  role?: AppRole;
  aal?: AssuranceLevel;
  factorId?: string | null;
}): AuthClient {
  return {
    getSession: vi.fn(async () =>
      options.authenticated ? { userId: 'u-role-test' } : null,
    ),
    onAuthStateChange: vi.fn(() => () => {}),
    signInWithPassword: vi.fn(async () => ({ userId: null, error: new Error('nope') })),
    signOut: vi.fn(async () => {}),
    loadProfile: vi.fn(async () =>
      options.authenticated && options.role
        ? {
            id: 'u-role-test',
            branchId: 'branch-1',
            role: options.role,
            fullName: `Người dùng ${options.role}`,
            isActive: true,
          }
        : null,
    ),
    getMfaState: vi.fn(async () => ({
      currentLevel: options.aal ?? 'aal1',
      verifiedTotpFactorId: options.factorId ?? null,
    })),
    enrollTotp: vi.fn(async () => ({
      factorId: 'f-enroll',
      qrCode: 'data:image/svg+xml;utf-8,<svg></svg>',
      secret: 'SECRET123',
    })),
    verifyTotp: vi.fn(async () => ({ error: null })),
    updatePassword: vi.fn(async () => ({ error: null })),
  };
}

describe('RoleGuard & role-based navigation (3 roles)', () => {
  it('redirects unauthenticated users to /login', async () => {
    const client = createRoleClient({ authenticated: false });

    render(
      <MemoryRouter initialEntries={['/staff/order']}>
        <AppShellRouter appEnv="development" authClient={client} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: /đăng nhập/i }),
    ).toBeInTheDocument();
  });

  it('allows staff on /staff/order with bottom tab bar and blocks /manager and /admin', async () => {
    const client = createRoleClient({
      authenticated: true,
      role: 'staff',
      aal: 'aal1',
    });

    render(
      <MemoryRouter initialEntries={['/staff/order']}>
        <AppShellRouter appEnv="development" authClient={client} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('navigation', { name: /điều hướng nhân viên/i }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /order/i })[0]).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /ca của tôi/i })[0]).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /chấm công/i })[0]).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /phiếu lương/i })).toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: /menu nhân viên/i }),
    ).toBeInTheDocument();
  });

  it('blocks staff from accessing /manager/overview and /admin/overview', async () => {
    const client = createRoleClient({
      authenticated: true,
      role: 'staff',
      aal: 'aal1',
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/manager/overview']}>
        <AppShellRouter appEnv="development" authClient={client} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: /không có quyền truy cập/i }),
    ).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter initialEntries={['/admin/overview']}>
        <AppShellRouter appEnv="development" authClient={client} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: /không có quyền truy cập/i }),
    ).toBeInTheDocument();
  });

  it('redirects manager without AAL2 to /mfa', async () => {
    const client = createRoleClient({
      authenticated: true,
      role: 'manager',
      aal: 'aal1',
      factorId: 'factor-mgr',
    });

    render(
      <MemoryRouter initialEntries={['/manager/overview']}>
        <AppShellRouter appEnv="development" authClient={client} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: /nhập mã xác thực hai lớp/i }),
    ).toBeInTheDocument();
  });

  it('allows manager (aal2) on /manager/overview with sidebar+tabs and blocks /admin/overview', async () => {
    const client = createRoleClient({
      authenticated: true,
      role: 'manager',
      aal: 'aal2',
      factorId: 'factor-mgr',
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/manager/overview']}>
        <AppShellRouter appEnv="development" authClient={client} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('navigation', { name: /menu quản lý/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('navigation', { name: /điều hướng nhanh/i }),
    ).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter initialEntries={['/admin/overview']}>
        <AppShellRouter appEnv="development" authClient={client} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: /không có quyền truy cập/i }),
    ).toBeInTheDocument();
  });

  it('allows admin (aal2) on /admin/overview with admin sidebar and payroll/staff links', async () => {
    const client = createRoleClient({
      authenticated: true,
      role: 'admin',
      aal: 'aal2',
      factorId: 'factor-adm',
    });

    render(
      <MemoryRouter initialEntries={['/admin/overview']}>
        <AppShellRouter appEnv="development" authClient={client} />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(
        screen.getByRole('navigation', { name: /menu quản lý/i }),
      ).toBeInTheDocument(),
    );
    expect(screen.getAllByRole('link', { name: /nhân sự/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /lương/i }).length).toBeGreaterThan(0);
  });
});
