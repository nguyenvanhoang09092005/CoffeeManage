import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/auth-context';
import type { AuthClient } from '../auth/types';
import { AppShell } from './AppShell';
import { EmptyState, PageContainer, PageHeader, ToggleSwitch } from './PageLayout';

function createManagerAuth(): AuthClient {
  return {
    getSession: vi.fn(async () => ({ userId: 'u-mgr' })),
    onAuthStateChange: vi.fn(() => () => {}),
    signInWithPassword: vi.fn(async () => ({ userId: 'u-mgr', error: null })),
    signOut: vi.fn(async () => {}),
    loadProfile: vi.fn(async () => ({
      id: 'u-mgr',
      branchId: '11111111-1111-1111-1111-111111111111',
      role: 'manager' as const,
      fullName: 'Quản lý A',
      isActive: true,
    })),
    getMfaState: vi.fn(async () => ({
      currentLevel: 'aal2' as const,
      verifiedTotpFactorId: 'f-1',
    })),
    enrollTotp: vi.fn(async () => ({
      factorId: 'f-1',
      qrCode: 'data:image/svg+xml;utf-8,<svg></svg>',
      secret: 'S',
    })),
    verifyTotp: vi.fn(async () => ({ error: null })),
    updatePassword: vi.fn(async () => ({ error: null })),
  };
}

describe('Shared Layout & Collapsible Sidebar', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('persists desktop sidebar collapsed state in localStorage', async () => {
    render(
      <MemoryRouter initialEntries={['/manager/menu']}>
        <AuthProvider client={createManagerAuth()}>
          <Routes>
            <Route element={<AppShell appEnv="development" />}>
              <Route path="/manager/menu" element={<div>Menu Content</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    const toggleBtn = await screen.findByRole('button', { name: /thu gọn thanh bên/i });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(toggleBtn);
    expect(window.localStorage.getItem('coffeemanage.sidebar.collapsed')).toBe('1');
    expect(screen.getByRole('button', { name: /mở rộng thanh bên/i })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('renders PageContainer, PageHeader, EmptyState and ToggleSwitch cleanly', () => {
    const onChange = vi.fn();
    render(
      <PageContainer>
        <PageHeader title="Trang mẫu" description="Mô tả ngắn" />
        <EmptyState title="Trống" description="Chưa có dữ liệu" />
        <ToggleSwitch checked={true} onCheckedChange={onChange} label="Bật tính năng" />
      </PageContainer>,
    );

    expect(screen.getByRole('heading', { name: 'Trang mẫu' })).toBeInTheDocument();
    expect(screen.getByText('Trống')).toBeInTheDocument();

    const sw = screen.getByRole('switch', { name: 'Bật tính năng' });
    expect(sw).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(false);
  });
});
