import { AdminUserDomainError, type AppRole, type AuthActor } from './admin-users.js';

export type UserManagementAction =
  | 'list_users'
  | 'view_detail'
  | 'create_user'
  | 'update_user'
  | 'suspend_user'
  | 'lock_user'
  | 'unlock_user'
  | 'reset_password'
  | 'force_logout'
  | 'reset_mfa'
  | 'offboard_user'
  | 'soft_delete_user'
  | 'hard_delete_user'
  | 'approve_user'
  | 'request_manager_action'
  | 'resend_invite'
  | 'bulk_import'
  | 'export_users'
  | 'manage_settings'
  | 'view_audit';

export const PERMISSION_MATRIX: Record<UserManagementAction, readonly AppRole[]> = {
  list_users: ['admin', 'manager'],
  view_detail: ['admin', 'manager'],
  create_user: ['admin', 'manager'],
  update_user: ['admin', 'manager'],
  suspend_user: ['admin', 'manager'],
  lock_user: ['admin'],
  unlock_user: ['admin'],
  reset_password: ['admin'],
  force_logout: ['admin'],
  reset_mfa: ['admin'],
  offboard_user: ['admin'],
  soft_delete_user: ['admin'],
  hard_delete_user: ['admin'],
  approve_user: ['admin'],
  request_manager_action: ['manager'],
  resend_invite: ['admin', 'manager'],
  bulk_import: ['admin', 'manager'],
  export_users: ['admin'],
  manage_settings: ['admin'],
  view_audit: ['admin'],
};

export const MANAGER_CREATE_ALLOWED_FIELDS = new Set<string>([
  'email',
  'full_name',
  'phone',
  'job_title',
  'hired_at',
  'notes',
  'role',
  'branch_id',
  'permission_template',
]);

export const MANAGER_UPDATE_ALLOWED_FIELDS = new Set<string>([
  'full_name',
  'phone',
  'job_title',
  'hired_at',
  'notes',
  'permission_template',
]);

export const ADMIN_MAX_BULK_IMPORT_ROWS = 2000;
export const MANAGER_MAX_BULK_IMPORT_ROWS = 20;

export function assertActionAllowed(actor: AuthActor, action: UserManagementAction): void {
  const allowedRoles = PERMISSION_MATRIX[action];
  if (!allowedRoles.includes(actor.role)) {
    throw new AdminUserDomainError(
      403,
      'FORBIDDEN',
      `Vai trò ${actor.role} không có quyền thực hiện thao tác ${action}`,
    );
  }
}

/**
 * Validates that a create-user payload does not contain any field or value outside the actor's role scope.
 * Out-of-scope fields ALWAYS return 403 (never silently stripped).
 */
export function assertCreateUserPayloadInScope(
  actor: AuthActor,
  rawBody: Record<string, unknown>,
): void {
  assertActionAllowed(actor, 'create_user');
  if (actor.role === 'admin') {
    return;
  }

  // Manager restrictions
  for (const [key, val] of Object.entries(rawBody)) {
    if (val === undefined) continue;
    if (!MANAGER_CREATE_ALLOWED_FIELDS.has(key)) {
      throw new AdminUserDomainError(
        403,
        'FIELD_OUT_OF_SCOPE',
        `Quản lý không được phép gửi trường "${key}" khi tạo nhân viên`,
      );
    }
  }

  if (rawBody.role !== undefined && rawBody.role !== 'staff') {
    throw new AdminUserDomainError(
      403,
      'ROLE_OUT_OF_SCOPE',
      'Quản lý chỉ được tạo tài khoản vai trò Nhân viên (staff)',
    );
  }

  if (!actor.branchId) {
    throw new AdminUserDomainError(
      403,
      'BRANCH_OUT_OF_SCOPE',
      'Tài khoản quản lý chưa được gán chi nhánh',
    );
  }

  if (rawBody.branch_id !== undefined && rawBody.branch_id !== actor.branchId) {
    throw new AdminUserDomainError(
      403,
      'BRANCH_OUT_OF_SCOPE',
      'Quản lý chỉ được tạo nhân viên cho chi nhánh của mình',
    );
  }
}

/**
 * Validates that an update-user payload is within actor's role scope and target user scope.
 */
export function assertUpdateUserPayloadInScope(
  actor: AuthActor,
  rawBody: Record<string, unknown>,
  target: { id: string; role: AppRole; branch_id: string | null },
): void {
  assertActionAllowed(actor, 'update_user');
  if (actor.role === 'admin') {
    return;
  }

  if (rawBody.permission_template !== undefined && !['standard','cashier','barista','shift_lead'].includes(String(rawBody.permission_template))) {
    throw new AdminUserDomainError(403,'FIELD_OUT_OF_SCOPE','Quản lý chỉ được phân công vị trí phục vụ, pha chế, thu ngân hoặc trưởng ca');
  }
  // Manager can only edit staff in own branch
  if (target.role !== 'staff') {
    throw new AdminUserDomainError(
      403,
      'ROLE_OUT_OF_SCOPE',
      'Quản lý chỉ được sửa thông tin cơ bản của Nhân viên (staff)',
    );
  }
  if (!actor.branchId || target.branch_id !== actor.branchId) {
    throw new AdminUserDomainError(
      403,
      'BRANCH_OUT_OF_SCOPE',
      'Quản lý chỉ được thao tác nhân viên thuộc chi nhánh của mình',
    );
  }

  for (const [key, val] of Object.entries(rawBody)) {
    if (val === undefined) continue;
    if (!MANAGER_UPDATE_ALLOWED_FIELDS.has(key)) {
      throw new AdminUserDomainError(
        403,
        'FIELD_OUT_OF_SCOPE',
        `Quản lý không được phép chỉnh sửa trường "${key}"`,
      );
    }
  }
}

export function assertManagerTargetStaffInBranch(
  actor: AuthActor,
  target: { role: AppRole; branch_id: string | null },
): void {
  if (actor.role === 'admin') return;
  if (target.role !== 'staff' || !actor.branchId || target.branch_id !== actor.branchId) {
    throw new AdminUserDomainError(
      403,
      'FORBIDDEN',
      'Quản lý chỉ được thao tác trên nhân viên (staff) thuộc chi nhánh của mình',
    );
  }
}

export function getBulkImportLimit(role: AppRole): number {
  if (role === 'admin') return ADMIN_MAX_BULK_IMPORT_ROWS;
  if (role === 'manager') return MANAGER_MAX_BULK_IMPORT_ROWS;
  return 0;
}
