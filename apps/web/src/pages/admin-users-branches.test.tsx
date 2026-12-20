import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/auth-context';
import type { AuthClient, AuthProfile } from '../auth/types';
import {
  AdminUsersProvider,
  type AdminUserDetail,
  type AdminUsersClient,
  type BranchChoice,
} from '../features/admin-users/api-admin-users-client';
import AdminBranchesPage from './AdminBranchesPage';
import AdminUsersPage from './AdminUsersPage';

function makeAuthClient(profile: AuthProfile): AuthClient {
  return {
    getSession: vi.fn(async () => ({ userId: profile.id })),
    onAuthStateChange: vi.fn(() => () => undefined),
    signInWithPassword: vi.fn(async () => ({ userId: profile.id, error: null })),
    signOut: vi.fn(async () => undefined),
    loadProfile: vi.fn(async () => profile),
    getMfaState: vi.fn(async () => ({
      currentLevel: 'aal2' as const,
      verifiedTotpFactorId: 'factor-1',
    })),
    enrollTotp: vi.fn(async () => ({ factorId: 'f1', qrCode: 'data:image/png;base64,AA', secret: 'S' })),
    verifyTotp: vi.fn(async () => ({ error: null })),
    updatePassword: vi.fn(async () => ({ error: null })),
  };
}

const sampleBranches: BranchChoice[] = [
  {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'Chi nhánh Quận 1',
    address: '123 Lê Lợi',
    wage_region: 1,
    lat: 10.7758,
    lng: 106.7018,
    geofence_m: 120,
    opening_hours: '07:00 - 22:00',
    is_active: true,
  },
];

const sampleDetail: AdminUserDetail = {
  id: '22222222-2222-2222-2222-222222222222',
  email: 'staff1@quan.vn',
  full_name: 'Nguyễn Văn Pha Chế',
  phone: '0901234567',
  cccd_masked: '********1234',
  job_title: 'Pha chế',
  role: 'staff',
  branch_id: sampleBranches[0]!.id,
  branch_name: sampleBranches[0]!.name,
  is_active: true,
  status: 'active',
  created_at: '2026-01-01T00:00:00Z',
  audit_history: [
    {
      id: 1,
      at: '2026-01-01T00:00:00Z',
      actor: '00000000-0000-0000-0000-0000000000a1',
      actor_role: 'admin',
      action: 'ADMIN_CREATE_USER',
      entity: 'profiles',
      entity_id: '22222222-2222-2222-2222-222222222222',
      old_data: null,
      new_data: { role: 'staff' },
    },
  ],
};

describe('AdminUsersPage & AdminBranchesPage', () => {
  it('renders admin user list, creates employee showing one-time temp password, and opens audit history', async () => {
    const client: AdminUsersClient = {
      listBranches: vi.fn(async () => sampleBranches),
      listUsers: vi.fn(async () => ({
        users: [sampleDetail],
        total: 1,
        page: 1,
        page_size: 20,
      })),
      getUserDetail: vi.fn(async () => sampleDetail),
      createUser: vi.fn(async (payload) => ({
        ...sampleDetail,
        id: '33333333-3333-3333-3333-333333333333',
        email: payload.email,
        full_name: payload.full_name,
        temporary_password: 'TempPass!234567890',
      })),
      updateUserAccess: vi.fn(async () => undefined),
    };

    render(
      <MemoryRouter>
        <AuthProvider
          client={makeAuthClient({
            id: '00000000-0000-0000-0000-0000000000a1',
            branchId: sampleBranches[0]!.id,
            role: 'admin',
            fullName: 'Admin Chủ Quán',
            isActive: true,
          })}
        >
          <AdminUsersProvider client={client}>
            <AdminUsersPage />
          </AdminUsersProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Nguyễn Văn Pha Chế');

    // Open create form & submit
    fireEvent.click(screen.getByRole('button', { name: /Thêm nhân viên/i }));
    fireEvent.change(screen.getByPlaceholderText('Nguyễn Văn A'), {
      target: { value: 'Lê Thị Mới' },
    });
    fireEvent.change(screen.getByPlaceholderText('nhanvien@quan.vn'), {
      target: { value: 'moi@quan.vn' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo nhân viên' }));

    await waitFor(() => {
      expect(screen.getByTestId('created-temp-password-alert')).toHaveTextContent(
        'TempPass!234567890',
      );
    });

    // Open detail panel & switch to audit history tab
    fireEvent.click(screen.getByRole('button', { name: /Chi tiết/i }));
    await screen.findByText(/Lịch sử thay đổi/i);
    fireEvent.click(screen.getByRole('button', { name: /Lịch sử thay đổi/i }));
    await screen.findByText('Tạo tài khoản');
  });

  it('shows manager staff-only create form (pending approval) without CCCD/salary fields', async () => {
    const client: AdminUsersClient = {
      listBranches: vi.fn(async () => sampleBranches),
      listUsers: vi.fn(async () => ({
        users: [{ ...sampleDetail, cccd_masked: null, contract: null }],
        total: 1,
        page: 1,
        page_size: 20,
      })),
      createUser: vi.fn(),
      updateUserAccess: vi.fn(),
    };

    render(
      <MemoryRouter>
        <AuthProvider
          client={makeAuthClient({
            id: '00000000-0000-0000-0000-0000000000b1',
            branchId: sampleBranches[0]!.id,
            role: 'manager',
            fullName: 'Quản lý Ca',
            isActive: true,
          })}
        >
          <AdminUsersProvider client={client}>
            <AdminUsersPage />
          </AdminUsersProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Nguyễn Văn Pha Chế');
    fireEvent.click(screen.getByRole('button', { name: /Thêm nhân viên/i }));
    await screen.findByText(/Thêm nhân viên mới \(Chờ Admin duyệt/i);
    expect(screen.queryByPlaceholderText('079099012345')).toBeNull();
    expect(screen.queryByPlaceholderText('Mức lương (VND)')).toBeNull();
  });

  it('renders AdminBranchesPage and creates a new branch', async () => {
    const createBranch = vi.fn(async (payload) => ({
      id: '99999999-9999-9999-9999-999999999999',
      ...payload,
    }));
    const client: AdminUsersClient = {
      listBranches: vi.fn(async () => sampleBranches),
      createBranch,
      updateBranch: vi.fn(),
      deleteBranch: vi.fn(),
      listUsers: vi.fn(async () => []),
      createUser: vi.fn(),
      updateUserAccess: vi.fn(),
    };

    render(
      <MemoryRouter>
        <AdminUsersProvider client={client}>
          <AdminBranchesPage />
        </AdminUsersProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Chi nhánh Quận 1');
    fireEvent.click(screen.getByRole('button', { name: /Thêm chi nhánh/i }));
    fireEvent.change(screen.getByPlaceholderText('Chi nhánh Quận 1'), {
      target: { value: 'Chi nhánh Thủ Đức' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo chi nhánh' }));

    await waitFor(() => {
      expect(createBranch).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Chi nhánh Thủ Đức',
          wage_region: 1,
          geofence_m: 100,
        }),
      );
    });
  });

  it('requires explicit cancel or confirm before deleting a branch', async () => {
    const deleteBranch = vi.fn(async () => undefined);
    const client: AdminUsersClient = {
      listBranches: vi.fn(async () => sampleBranches),
      createBranch: vi.fn(),
      updateBranch: vi.fn(),
      deleteBranch,
      listUsers: vi.fn(async () => []),
      createUser: vi.fn(),
      updateUserAccess: vi.fn(),
    };

    render(
      <MemoryRouter>
        <AdminUsersProvider client={client}>
          <AdminBranchesPage />
        </AdminUsersProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Chi nhánh Quận 1');
    fireEvent.click(screen.getByRole('button', { name: 'Xóa' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Hành động này không thể hoàn tác');
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(deleteBranch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Xóa' }));
    const deleteButtons = screen.getAllByRole('button', { name: 'Xóa' });
    fireEvent.click(deleteButtons[deleteButtons.length - 1]!);
    await waitFor(() => expect(deleteBranch).toHaveBeenCalledWith(sampleBranches[0]!.id));
  });
});
