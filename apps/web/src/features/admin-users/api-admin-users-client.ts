import type { SupabaseClient } from '@supabase/supabase-js';
import { createContext, createElement, useContext, useMemo, type ReactNode } from 'react';
import * as z from 'zod/v4-mini';
import type { AppRole } from '../../auth/types';

export type Gender = 'male' | 'female' | 'other';
export type ContractType = 'full_time' | 'part_time' | 'probation' | 'seasonal';
export type PayType = 'hourly' | 'monthly';
export type AccountStatus =
  | 'active'
  | 'suspended'
  | 'locked'
  | 'offboarded'
  | 'pending_activation';

export interface UserContractSummary {
  id: string;
  contract_type: ContractType;
  pay_type: PayType;
  base_rate_vnd: number;
  effective_from: string;
  effective_to: string | null;
}

export interface AdminUserItem {
  id: string;
  email: string | null;
  full_name: string;
  phone: string | null;
  date_of_birth?: string | null;
  gender?: Gender | null;
  cccd_masked?: string | null;
  address?: string | null;
  emergency_contact?: string | null;
  job_title?: string | null;
  hired_at?: string | null;
  notes?: string | null;
  role: AppRole;
  branch_id: string | null;
  branch_name: string | null;
  is_active: boolean;
  status?: AccountStatus;
  must_change_password?: boolean;
  suspended_until?: string | null;
  suspend_reason?: string | null;
  locked_at?: string | null;
  offboarded_at?: string | null;
  deleted_at?: string | null;
  contract?: UserContractSummary | null;
  created_at: string;
}

export interface AuditHistoryEntry {
  id: number;
  at: string;
  actor: string | null;
  actor_role: AppRole | null;
  action: string;
  entity: string;
  entity_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}

export interface AdminUserDetail extends AdminUserItem {
  audit_history: AuditHistoryEntry[];
}

export interface BranchChoice {
  id: string;
  name: string;
  address?: string | null;
  wage_region?: 1 | 2 | 3 | 4;
  lat?: number | null;
  lng?: number | null;
  geofence_m?: number;
  opening_hours?: string | null;
  is_active?: boolean;
  created_at?: string;
}

export interface CreateBranchPayload {
  name: string;
  address?: string | null;
  wage_region: 1 | 2 | 3 | 4;
  lat?: number | null;
  lng?: number | null;
  geofence_m: number;
  opening_hours?: string | null;
  is_active?: boolean;
}

export interface UpdateBranchPayload {
  name?: string;
  address?: string | null;
  wage_region?: 1 | 2 | 3 | 4;
  lat?: number | null;
  lng?: number | null;
  geofence_m?: number;
  opening_hours?: string | null;
  is_active?: boolean;
}

export interface ContractInput {
  contract_type: ContractType;
  pay_type: PayType;
  base_rate_vnd: number;
  effective_from?: string;
  note?: string | null;
}

export interface CreateAdminUserPayload {
  email: string;
  password?: string;
  full_name: string;
  phone?: string | null;
  date_of_birth?: string | null;
  gender?: Gender | null;
  cccd?: string | null;
  address?: string | null;
  emergency_contact?: string | null;
  job_title?: string | null;
  hired_at?: string | null;
  notes?: string | null;
  role: AppRole;
  branch_id: string;
  must_change_password?: boolean;
  contract?: ContractInput;
}

export interface CreateAdminUserResult {
  user: AdminUserItem;
  temporary_password?: string;
}

export interface UpdateAdminUserPayload {
  full_name?: string;
  phone?: string | null;
  date_of_birth?: string | null;
  gender?: Gender | null;
  cccd?: string | null;
  address?: string | null;
  emergency_contact?: string | null;
  job_title?: string | null;
  hired_at?: string | null;
  notes?: string | null;
  role?: AppRole;
  branch_id?: string;
  is_active?: boolean;
  current_password?: string;
  contract?: ContractInput;
}

export interface ListUsersQuery {
  q?: string;
  role?: AppRole;
  branch_id?: string;
  status?: AccountStatus;
  page?: number;
  page_size?: number;
}

export interface ListUsersResult {
  users: AdminUserItem[];
  total: number;
  page: number;
  page_size: number;
}

export interface ResetPasswordResult {
  mode: 'temp_password' | 'email';
  temporary_password?: string;
  sent?: boolean;
}

export const CreateEmployeeFormSchema = z.object({
  full_name: z.string().check(z.trim(), z.minLength(1, 'Vui lòng nhập họ và tên.'), z.maxLength(120)),
  email: z.pipe(z.string().check(z.trim()), z.email('Email không hợp lệ.').check(z.maxLength(254))),
  phone: z.optional(
    z.string().check(z.trim(), z.regex(/^$|^[0-9+\-\s]{8,20}$/, 'Số điện thoại không hợp lệ (8–20 ký tự).')),
  ),
  cccd: z.optional(
    z.string().check(z.trim(), z.regex(/^$|^[0-9]{9}([0-9]{3})?$/, 'CCCD phải gồm 9 hoặc 12 chữ số.')),
  ),
  branch_id: z.string().check(z.minLength(1, 'Vui lòng chọn chi nhánh.')),
});

export const BranchFormSchema = z.object({
  name: z.string().check(z.trim(), z.minLength(1, 'Vui lòng nhập tên chi nhánh.'), z.maxLength(120)),
  wage_region: z.number().check(z.minimum(1), z.maximum(4)),
  geofence_m: z.number().check(z.minimum(10, 'Bán kính geofence từ 10–1000m.'), z.maximum(1000, 'Bán kính geofence từ 10–1000m.')),
});

export interface AdminUsersClient {
  listBranches(): Promise<BranchChoice[]>;
  createBranch?(payload: CreateBranchPayload): Promise<BranchChoice>;
  updateBranch?(branchId: string, patch: UpdateBranchPayload): Promise<BranchChoice>;
  deleteBranch?(branchId: string): Promise<void>;
  listUsers(query?: ListUsersQuery): Promise<AdminUserItem[] | ListUsersResult>;
  getUserDetail?(userId: string): Promise<AdminUserDetail>;
  createUser(payload: CreateAdminUserPayload): Promise<AdminUserItem & { temporary_password?: string }>;
  updateUserAccess(userId: string, patch: UpdateAdminUserPayload): Promise<void>;
  suspendUser?(userId: string, reason: string, suspendedUntil?: string | null): Promise<void>;
  lockUser?(userId: string, reason?: string): Promise<void>;
  unlockUser?(userId: string): Promise<void>;
  resetPassword?(userId: string, mode: 'temp_password' | 'email'): Promise<ResetPasswordResult>;
  forceLogout?(userId: string): Promise<void>;
  resetMfa?(userId: string): Promise<{ deleted_factors: number }>;
  offboardUser?(userId: string, reason?: string): Promise<void>;
  softDeleteUser?(userId: string, reason?: string): Promise<void>;
  hardDeleteUser?(userId: string, confirmEmail: string): Promise<void>;
}

export class AdminUsersApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'AdminUsersApiError';
    this.status = status;
    this.code = code;
  }
}

export function translateAdminUserError(err: unknown): string {
  if (err instanceof AdminUsersApiError) {
    switch (err.code) {
      case 'MFA_AAL2_REQUIRED':
        return 'Cần xác thực 2 bước (MFA / AAL2) để truy cập chức năng quản trị.';
      case 'REAUTH_REQUIRED':
        return 'Thao tác nhạy cảm yêu cầu đăng nhập lại bằng mật khẩu trong vòng 5 phút gần đây. Vui lòng đăng xuất và đăng nhập lại.';
      case 'ADMIN_ROLE_PASSWORD_REQUIRED':
        return 'Vui lòng nhập lại mật khẩu hiện tại của bạn để cấp quyền Quản trị viên.';
      case 'REAUTH_PASSWORD_INVALID':
        return 'Mật khẩu xác nhận không chính xác.';
      case 'SELF_LOCKOUT_FORBIDDEN':
        return 'Bạn không thể tự hạ quyền, tạm dừng, khóa hoặc xóa tài khoản của chính mình.';
      case 'LAST_ADMIN_FORBIDDEN':
        return 'Hệ thống luôn phải còn ít nhất 1 Quản trị viên đang hoạt động.';
      case 'USER_HAS_BUSINESS_DATA':
        return 'Không thể xóa vĩnh viễn vì nhân sự đã phát sinh dữ liệu chấm công, đơn hàng, ca làm hoặc lương. Vui lòng dùng Xóa mềm.';
      case 'EMAIL_CONFIRM_MISMATCH':
        return 'Email xác nhận không khớp với tài khoản cần xóa vĩnh viễn.';
      case 'BRANCH_HAS_DEPENDENCIES':
        return 'Không thể xóa chi nhánh đang có nhân viên, đơn hàng hoặc dữ liệu vận hành. Vui lòng chuyển sang Ngừng hoạt động.';
      case 'ACCOUNT_TEMP_LOCKED':
        return 'Tạm khóa thao tác quản trị do nhiều lần xác thực không hợp lệ. Vui lòng thử lại sau 15 phút.';
      case 'VALIDATION_ERROR':
        return 'Dữ liệu nhập chưa hợp lệ. Vui lòng kiểm tra lại các trường bắt buộc.';
      case 'UNAUTHORIZED':
        return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
      case 'FORBIDDEN':
        return 'Bạn không có quyền thực hiện thao tác này.';
      default:
        return err.status >= 500
          ? 'Lỗi máy chủ khi xử lý yêu cầu. Vui lòng thử lại.'
          : err.message || 'Không thể hoàn tất thao tác. Vui lòng kiểm tra dữ liệu và thử lại.';
    }
  }
  return 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
}

export function createApiAdminUsersClient(
  supabase: SupabaseClient,
  apiUrl: string,
): AdminUsersClient {
  const baseUrl = apiUrl.replace(/\/+$/, '');

  async function getToken(): Promise<string> {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.access_token) {
      throw new AdminUsersApiError(401, 'UNAUTHORIZED', 'Phiên đăng nhập đã hết hạn');
    }
    return data.session.access_token;
  }

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const token = await getToken();
    let res: Response;
    try {
      res = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
          ...init?.headers,
        },
      });
    } catch {
      throw new AdminUsersApiError(0, 'NETWORK_ERROR', 'Network error');
    }

    const body = (await res.json().catch(() => null)) as {
      error?: { code?: string; message?: string };
    } | null;

    if (!res.ok) {
      throw new AdminUsersApiError(
        res.status,
        body?.error?.code ?? 'API_ERROR',
        body?.error?.message ?? `HTTP ${res.status}`,
      );
    }

    return body as T;
  }

  return {
    async listBranches(): Promise<BranchChoice[]> {
      try {
        const res = await request<{ branches: BranchChoice[] }>('/admin/branches');
        return res.branches ?? [];
      } catch {
        const { data, error } = await supabase
          .from('branches')
          .select('id, name, address, wage_region, lat, lng, geofence_m, opening_hours, is_active, created_at')
          .order('name', { ascending: true });
        if (error) return [];
        return (data ?? []) as BranchChoice[];
      }
    },

    async createBranch(payload: CreateBranchPayload): Promise<BranchChoice> {
      const res = await request<{ branch: BranchChoice }>('/admin/branches', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.branch;
    },

    async updateBranch(branchId: string, patch: UpdateBranchPayload): Promise<BranchChoice> {
      const res = await request<{ branch: BranchChoice }>(`/admin/branches/${branchId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      return res.branch;
    },

    async deleteBranch(branchId: string): Promise<void> {
      await request(`/admin/branches/${branchId}`, { method: 'DELETE' });
    },

    async listUsers(query?: ListUsersQuery): Promise<ListUsersResult> {
      const params = new URLSearchParams();
      if (query?.q) params.set('q', query.q);
      if (query?.role) params.set('role', query.role);
      if (query?.branch_id) params.set('branch_id', query.branch_id);
      if (query?.status) params.set('status', query.status);
      if (query?.page) params.set('page', String(query.page));
      if (query?.page_size) params.set('page_size', String(query.page_size));
      const qs = params.toString();
      const data = await request<ListUsersResult>(`/admin/users${qs ? `?${qs}` : ''}`);
      return {
        users: data.users ?? [],
        total: data.total ?? (data.users?.length ?? 0),
        page: data.page ?? 1,
        page_size: data.page_size ?? 20,
      };
    },

    async getUserDetail(userId: string): Promise<AdminUserDetail> {
      const data = await request<{ user: AdminUserDetail }>(`/admin/users/${userId}`);
      return data.user;
    },

    async createUser(payload: CreateAdminUserPayload): Promise<AdminUserItem & { temporary_password?: string }> {
      const data = await request<{
        user: {
          id: string;
          email: string;
          full_name: string;
          role: AppRole;
          branch_id: string;
          is_active: boolean;
          must_change_password?: boolean;
          temporary_password?: string;
        };
        temporary_password?: string;
      }>('/admin/users', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return {
        ...data.user,
        phone: payload.phone ?? null,
        branch_name: null,
        created_at: new Date().toISOString(),
        temporary_password: data.temporary_password ?? data.user.temporary_password,
      };
    },

    async updateUserAccess(userId: string, patch: UpdateAdminUserPayload): Promise<void> {
      await request(`/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    },

    async suspendUser(userId: string, reason: string, suspendedUntil?: string | null): Promise<void> {
      await request(`/admin/users/${userId}/suspend`, {
        method: 'POST',
        body: JSON.stringify({
          reason,
          ...(suspendedUntil ? { suspended_until: suspendedUntil } : {}),
        }),
      });
    },

    async lockUser(userId: string, reason?: string): Promise<void> {
      await request(`/admin/users/${userId}/lock`, {
        method: 'POST',
        body: JSON.stringify(reason ? { reason } : {}),
      });
    },

    async unlockUser(userId: string): Promise<void> {
      await request(`/admin/users/${userId}/unlock`, { method: 'POST' });
    },

    async resetPassword(userId: string, mode: 'temp_password' | 'email'): Promise<ResetPasswordResult> {
      return request<ResetPasswordResult>(`/admin/users/${userId}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ mode }),
      });
    },

    async forceLogout(userId: string): Promise<void> {
      await request(`/admin/users/${userId}/force-logout`, { method: 'POST' });
    },

    async resetMfa(userId: string): Promise<{ deleted_factors: number }> {
      return request<{ deleted_factors: number }>(`/admin/users/${userId}/reset-mfa`, {
        method: 'POST',
      });
    },

    async offboardUser(userId: string, reason?: string): Promise<void> {
      await request(`/admin/users/${userId}/offboard`, {
        method: 'POST',
        body: JSON.stringify(reason ? { reason } : {}),
      });
    },

    async softDeleteUser(userId: string, reason?: string): Promise<void> {
      await request(`/admin/users/${userId}`, {
        method: 'DELETE',
        body: JSON.stringify(reason ? { reason } : {}),
      });
    },

    async hardDeleteUser(userId: string, confirmEmail: string): Promise<void> {
      await request(`/admin/users/${userId}?hard=true`, {
        method: 'DELETE',
        body: JSON.stringify({ confirm_email: confirmEmail }),
      });
    },
  };
}

const AdminUsersContext = createContext<AdminUsersClient | null>(null);

function createFallbackAdminUsersClient(): AdminUsersClient {
  return {
    listBranches: async () => [],
    listUsers: async () => ({ users: [], total: 0, page: 1, page_size: 20 }),
    createUser: async () => {
      throw new Error('Admin users client not configured');
    },
    updateUserAccess: async () => {
      throw new Error('Admin users client not configured');
    },
  };
}

export function AdminUsersProvider({
  client,
  children,
}: {
  client?: AdminUsersClient;
  children: ReactNode;
}) {
  const fallback = useMemo(() => createFallbackAdminUsersClient(), []);
  return createElement(AdminUsersContext.Provider, { value: client ?? fallback }, children);
}

export function useAdminUsers(): AdminUsersClient {
  const ctx = useContext(AdminUsersContext);
  if (!ctx) throw new Error('useAdminUsers must be used within AdminUsersProvider');
  return ctx;
}

export function useOptionalAdminUsers(): AdminUsersClient | null {
  return useContext(AdminUsersContext);
}
