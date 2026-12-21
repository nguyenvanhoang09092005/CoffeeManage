import { createClient } from '@supabase/supabase-js';
import {
  encryptCccd,
  generateTemporaryPassword,
  maskCccd,
} from './cccd-crypto.js';

export type AppRole = 'admin' | 'manager' | 'staff';
export type Gender = 'male' | 'female' | 'other';
export type ContractType = 'full_time' | 'part_time' | 'probation' | 'seasonal';
export type PayType = 'hourly' | 'monthly';
export type AccountStatus =
  | 'active'
  | 'pending_approval'
  | 'suspended'
  | 'locked'
  | 'offboarded'
  | 'pending_activation';

export type PermissionTemplate = 'standard' | 'cashier' | 'barista' | 'shift_lead' | 'custom';
export type ApprovalStatus = 'approved' | 'pending' | 'rejected';
export type InviteStatus = 'queued' | 'sent' | 'failed' | 'accepted' | 'expired';

export interface AuthActor {
  id: string;
  email?: string | null;
  role: AppRole;
  branchId: string | null;
  isActive: boolean;
  aal: string | null;
  passwordAuthAt: number | null;
}

export interface AuthVerifier {
  verifyBearerToken(token: string): Promise<AuthActor | null>;
  recordAccessDenied?(actor: AuthActor, route: string): Promise<void>;
  verifyPassword?(email: string, password: string): Promise<boolean>;
}

export interface ContractInput {
  contract_type: ContractType;
  pay_type: PayType;
  base_rate_vnd: number;
  effective_from?: string;
  note?: string | null;
}

export interface CreateUserInput {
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
  initial_password_expires_days?: number;
  activate_immediately?: boolean;
  permission_template?: PermissionTemplate;
  custom_permissions?: Record<string, boolean>;
  contract?: ContractInput;
}

export interface CreatedUser {
  id: string;
  email: string;
  full_name: string;
  role: AppRole;
  branch_id: string;
  is_active: boolean;
  approval_status?: ApprovalStatus;
  must_change_password?: boolean;
  temporary_password?: string;
  invite_status?: InviteStatus | 'skipped';
}

export interface UpdateUserAccessInput {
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
  permission_template?: PermissionTemplate;
  custom_permissions?: Record<string, boolean>;
  contract?: ContractInput;
}

export interface UpdatedUserAccess {
  id: string;
  role: AppRole;
  branch_id: string | null;
  is_active: boolean;
}

export interface AuditRecordInput {
  actor: string;
  actor_role: AppRole;
  source: 'user' | 'service' | 'system';
  action: string;
  entity: string;
  entity_id: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}

export interface UserContractSummary {
  id: string;
  contract_type: ContractType;
  pay_type: PayType;
  base_rate_vnd: number;
  effective_from: string;
  effective_to: string | null;
}

export interface AdminUserListItem {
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
  approval_status?: ApprovalStatus;
  created_by?: string | null;
  permission_template?: PermissionTemplate;
  invite_status?: InviteStatus | null;
  must_change_password?: boolean;
  initial_password_expires_at?: string | null;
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

export interface AdminUserDetail extends AdminUserListItem {
  audit_history: AuditHistoryEntry[];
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
  users: AdminUserListItem[];
  total: number;
  page: number;
  page_size: number;
}

export interface SuspendUserInput {
  reason: string;
  suspended_until?: string | null;
}

export interface ResetPasswordResult {
  mode: 'temp_password' | 'email';
  temporary_password?: string;
  sent?: boolean;
}

export interface ManagerActionRequestItem {
  id: string;
  branch_id: string;
  target_user_id: string;
  requested_by: string;
  action_kind: 'lock' | 'offboard';
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  resolution_note: string | null;
  created_at: string;
}

export interface BulkImportRowInput {
  email: string;
  full_name: string;
  phone?: string | null;
  job_title?: string | null;
  role?: AppRole;
  branch_id?: string;
  permission_template?: PermissionTemplate;
}

export interface BulkImportResult {
  total: number;
  valid_count: number;
  created_count: number;
  dry_run: boolean;
  errors: Array<{ row: number; email: string; message: string }>;
}

export interface AdminUserService {
  writeUserExportAudit?(actor: AuthActor, metadata: { row_count: number; include_sensitive: boolean; total: number; truncated: boolean }): Promise<void>;
  listUsers?(actor?: AuthActor, query?: ListUsersQuery): Promise<AdminUserListItem[] | ListUsersResult>;
  getUserDetail?(actor: AuthActor, userId: string): Promise<AdminUserDetail | null>;
  getTargetAccessMeta?(userId: string): Promise<{ id: string; role: AppRole; branch_id: string | null; created_by: string | null } | null>;
  createUser(actor: AuthActor, input: CreateUserInput): Promise<CreatedUser>;
  updateUserAccess(
    actor: AuthActor,
    userId: string,
    patch: UpdateUserAccessInput,
  ): Promise<UpdatedUserAccess | null>;
  approveUser?(actor: AuthActor, userId: string): Promise<void>;
  rejectUser?(actor: AuthActor, userId: string, reason: string): Promise<void>;
  requestManagerAction?(
    actor: AuthActor,
    userId: string,
    actionKind: 'lock' | 'offboard',
    reason: string,
  ): Promise<ManagerActionRequestItem>;
  listManagerActionRequests?(actor: AuthActor): Promise<ManagerActionRequestItem[]>;
  resolveManagerActionRequest?(
    actor: AuthActor,
    requestId: string,
    decision: 'approved' | 'rejected',
    note?: string,
  ): Promise<void>;
  resendInvite?(actor: AuthActor, userId: string): Promise<{ status: InviteStatus; sent_at: string }>;
  bulkImportUsers?(
    actor: AuthActor,
    rows: BulkImportRowInput[],
    options: { dry_run: boolean; send_invites: boolean },
  ): Promise<BulkImportResult>;
  suspendUser?(actor: AuthActor, userId: string, input: SuspendUserInput): Promise<void>;
  lockUser?(actor: AuthActor, userId: string, reason?: string): Promise<void>;
  unlockUser?(actor: AuthActor, userId: string): Promise<void>;
  resetPassword?(
    actor: AuthActor,
    userId: string,
    mode: 'temp_password' | 'email',
  ): Promise<ResetPasswordResult>;
  forceLogout?(actor: AuthActor, userId: string): Promise<void>;
  resetMfa?(actor: AuthActor, userId: string): Promise<{ deleted_factors: number }>;
  offboardUser?(actor: AuthActor, userId: string, reason?: string): Promise<void>;
  softDeleteUser?(actor: AuthActor, userId: string, reason?: string): Promise<void>;
  hardDeleteUser?(actor: AuthActor, userId: string, confirmEmail: string): Promise<void>;
}

export class UpstreamAuthError extends Error {
  readonly statusCode = 502;
  readonly code = 'AUTH_PROVIDER_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'UpstreamAuthError';
  }
}

export class AdminUserDomainError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'AdminUserDomainError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function computeAccountStatus(row: {
  is_active: boolean;
  approval_status?: ApprovalStatus | null;
  offboarded_at?: string | null;
  locked_at?: string | null;
  suspended_until?: string | null;
  suspend_reason?: string | null;
  must_change_password?: boolean;
  initial_password_expires_at?: string | null;
  last_sign_in_at?: string | null;
}): AccountStatus {
  if (row.approval_status === 'pending') return 'pending_approval';
  if (row.offboarded_at) return 'offboarded';
  if (row.locked_at) return 'locked';
  if (!row.is_active && (row.suspended_until || row.suspend_reason)) return 'suspended';
  if (!row.is_active) return 'locked';
  if (
    row.must_change_password &&
    row.initial_password_expires_at &&
    new Date(row.initial_password_expires_at).getTime() <= Date.now()
  ) {
    return 'pending_activation';
  }
  if (row.must_change_password && !row.last_sign_in_at) return 'pending_activation';
  return 'active';
}

function scrubAuditJson(data: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!data) return null;
  const forbidden = new Set([
    'password',
    'temporary_password',
    'current_password',
    'cccd',
    'cccd_encrypted',
  ]);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (!forbidden.has(k)) {
      out[k] = v;
    }
  }
  return out;
}

function decodeVerifiedJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) {
    return null;
  }

  try {
    const decoded = Buffer.from(parts[1], 'base64url').toString('utf8');
    const parsed = JSON.parse(decoded) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Extracts `aal` claim from a JWT payload ONLY AFTER signature/session
 * has been cryptographically verified via Supabase Auth (`auth.getUser`).
 */
export function extractAalFromVerifiedJwt(token: string): string | null {
  const payload = decodeVerifiedJwtPayload(token);
  return payload && typeof payload.aal === 'string' ? payload.aal : null;
}

/**
 * Extracts the latest `password` authentication timestamp (Unix seconds) from JWT `amr` claim
 * ONLY AFTER signature/session has been verified via Supabase Auth (`auth.getUser`).
 */
export function extractPasswordAuthAtFromVerifiedJwt(token: string): number | null {
  const payload = decodeVerifiedJwtPayload(token);
  if (!payload || !Array.isArray(payload.amr)) {
    return null;
  }

  let latest: number | null = null;
  for (const entry of payload.amr) {
    if (
      entry &&
      typeof entry === 'object' &&
      (entry as { method?: unknown }).method === 'password' &&
      typeof (entry as { timestamp?: unknown }).timestamp === 'number' &&
      Number.isFinite((entry as { timestamp: number }).timestamp)
    ) {
      const ts = (entry as { timestamp: number }).timestamp;
      if (latest === null || ts > latest) {
        latest = ts;
      }
    }
  }
  return latest;
}

interface ProfileRow {
  id: string;
  role: AppRole;
  branch_id: string | null;
  is_active: boolean;
  deleted_at?: string | null;
  full_name?: string;
  phone?: string | null;
  date_of_birth?: string | null;
  gender?: Gender | null;
  address?: string | null;
  emergency_contact?: string | null;
  job_title?: string | null;
  hired_at?: string | null;
  notes?: string | null;
  must_change_password?: boolean;
  initial_password_expires_at?: string | null;
  approval_status?: ApprovalStatus;
  created_by?: string | null;
  permission_template?: PermissionTemplate;
  suspended_until?: string | null;
  suspend_reason?: string | null;
  locked_at?: string | null;
  offboarded_at?: string | null;
  created_at?: string;
}

interface SupabaseErrorLike {
  message: string;
}

export interface SupabaseAdminLikeClient {
  auth: {
    getUser(token: string): Promise<{
      data: { user: { id: string; email?: string | null } | null };
      error: SupabaseErrorLike | null;
    }>;
    admin: {
      createUser(params: {
        email: string;
        password: string;
        email_confirm: boolean;
      }): Promise<{
        data: { user: { id: string } | null };
        error: SupabaseErrorLike | null;
      }>;
      deleteUser(id: string): Promise<{
        data: unknown;
        error: SupabaseErrorLike | null;
      }>;
      updateUserById(
        id: string,
        attributes: { ban_duration?: string; password?: string },
      ): Promise<{
        data: unknown;
        error: SupabaseErrorLike | null;
      }>;
    };
  };
  rpc(
    fn: string,
    args?: Record<string, unknown>,
  ): Promise<{ data: unknown; error: SupabaseErrorLike | null }>;
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): {
        single<T>(): Promise<{ data: T | null; error: SupabaseErrorLike | null }>;
        maybeSingle<T>(): Promise<{ data: T | null; error: SupabaseErrorLike | null }>;
      };
    };
    insert(values: Record<string, unknown> | AuditRecordInput): Promise<{ error: SupabaseErrorLike | null }>;
    update(values: Record<string, unknown>): {
      eq(column: string, value: string): {
        select(columns: string): {
          single<T>(): Promise<{ data: T | null; error: SupabaseErrorLike | null }>;
        };
      } & PromiseLike<{ error: SupabaseErrorLike | null }>;
    };
    delete(): {
      eq(column: string, value: string): Promise<{ error: SupabaseErrorLike | null }>;
    };
  };
}

export function createAdminServicesFromClient(
  supabase: SupabaseAdminLikeClient,
): { authVerifier: AuthVerifier; adminUserService: AdminUserService } {
  async function writeAudit(entry: AuditRecordInput): Promise<void> {
    const safeEntry: AuditRecordInput = {
      ...entry,
      old_data: scrubAuditJson(entry.old_data),
      new_data: scrubAuditJson(entry.new_data),
    };
    const { error } = await supabase.from('audit_log').insert(safeEntry);
    if (error) {
      throw new Error(`Audit log write failed: ${error.message}`);
    }
  }

  async function rollbackProfileAndAuthUser(
    userId: string,
    removeProfile: boolean,
    causeMessage: string,
  ): Promise<never> {
    const rollbackErrors: string[] = [];

    if (removeProfile) {
      const { error: profileDeleteError } = await supabase.from('profiles').delete().eq('id', userId);
      if (profileDeleteError) {
        rollbackErrors.push(`profile delete: ${profileDeleteError.message}`);
      }
    }

    const { error: deleteError } = await supabase.auth.admin.deleteUser(userId);
    if (deleteError) {
      rollbackErrors.push(`auth delete: ${deleteError.message}`);
    }

    if (rollbackErrors.length > 0) {
      throw new Error(`${causeMessage} (rollback failed: ${rollbackErrors.join('; ')})`);
    }
    throw new Error(causeMessage);
  }

  const authVerifier: AuthVerifier = {
    async recordAccessDenied(actor, route) {
      await writeAudit({actor:actor.id,actor_role:actor.role,source:'service',action:'ENDPOINT_ACCESS_DENIED',entity:'endpoint',entity_id:route,old_data:null,new_data:{branch_id:actor.branchId}});
    },
    async verifyBearerToken(token: string): Promise<AuthActor | null> {
      // Speculative profile read is only a latency hint. Authority remains getUser + ID equality.
      let hintedId: string | null = null;
      try { const sub=JSON.parse(Buffer.from(token.split('.')[1]??'','base64url').toString()).sub; if(typeof sub==='string' && /^[0-9a-f-]{36}$/i.test(sub))hintedId=sub; } catch { /* opaque tokens: normal path */ }
      const loadProfile=(id:string)=>supabase.from('profiles').select('id, role, branch_id, is_active').eq('id',id).single<ProfileRow>();
      const speculative=hintedId?Promise.resolve(loadProfile(hintedId)):null;
      const { data: userData, error: authError } = await supabase.auth.getUser(token);
      if (authError || !userData.user) {
        if(speculative)await speculative;
        return null;
      }
      const { data: profile, error: profileError } = hintedId===userData.user.id && speculative ? await speculative : await loadProfile(userData.user.id);

      if (profileError || !profile) {
        return null;
      }

      return {
        id: profile.id,
        email: userData.user.email ?? null,
        role: profile.role,
        branchId: profile.branch_id,
        isActive: profile.is_active,
        aal: extractAalFromVerifiedJwt(token),
        passwordAuthAt: extractPasswordAuthAtFromVerifiedJwt(token),
      };
    },
  };

  const adminUserService: AdminUserService = {
    async writeUserExportAudit(actor, metadata) {
      await writeAudit({ actor: actor.id, actor_role: actor.role, source: 'service', action: 'ADMIN_EXPORT_USERS', entity: 'profiles', entity_id: 'export', old_data: null, new_data: metadata });
    },
    async createUser(actor: AuthActor, input: CreateUserInput): Promise<CreatedUser> {
      const generated = !input.password;
      const effectivePassword = input.password ?? generateTemporaryPassword(18);
      const mustChange = input.must_change_password ?? generated;

      const { data: createdAuth, error: authError } = await supabase.auth.admin.createUser({
        email: input.email,
        password: effectivePassword,
        email_confirm: true,
      });

      if (authError || !createdAuth.user) {
        throw new UpstreamAuthError(
          `Failed to create auth user: ${authError?.message ?? 'unknown'}`,
        );
      }

      const userId = createdAuth.user.id;
      const profilePayload: Record<string, unknown> = {
        id: userId,
        branch_id: input.branch_id,
        role: input.role,
        full_name: input.full_name,
        phone: input.phone ?? null,
        is_active: true,
      };
      if (input.date_of_birth !== undefined) profilePayload.date_of_birth = input.date_of_birth;
      if (input.gender !== undefined) profilePayload.gender = input.gender;
      if (input.address !== undefined) profilePayload.address = input.address;
      if (input.emergency_contact !== undefined) profilePayload.emergency_contact = input.emergency_contact;
      if (input.job_title !== undefined) profilePayload.job_title = input.job_title;
      if (input.hired_at !== undefined) profilePayload.hired_at = input.hired_at;
      if (input.notes !== undefined) profilePayload.notes = input.notes;
      if (mustChange) profilePayload.must_change_password = true;

      const { error: profileError } = await supabase.from('profiles').insert(profilePayload);

      if (profileError) {
        await rollbackProfileAndAuthUser(
          userId,
          false,
          `Failed to create profile: ${profileError.message}`,
        );
      }

      try {
        await writeAudit({
          actor: actor.id,
          actor_role: actor.role,
          source: 'service',
          action: 'ADMIN_CREATE_USER',
          entity: 'profiles',
          entity_id: userId,
          old_data: null,
          new_data: {
            role: input.role,
            branch_id: input.branch_id,
            is_active: true,
            must_change_password: mustChange,
            job_title: input.job_title ?? null,
          },
        });
      } catch (auditErr) {
        const message = auditErr instanceof Error ? auditErr.message : 'Audit log write failed';
        await rollbackProfileAndAuthUser(userId, true, message);
      }

      return {
        id: userId,
        email: input.email,
        full_name: input.full_name,
        role: input.role,
        branch_id: input.branch_id,
        is_active: true,
        must_change_password: mustChange,
        ...(generated ? { temporary_password: effectivePassword } : {}),
      };
    },

    async updateUserAccess(
      actor: AuthActor,
      userId: string,
      patch: UpdateUserAccessInput,
    ): Promise<UpdatedUserAccess | null> {
      const { data: existing, error: fetchError } = await supabase
        .from('profiles')
        .select('id, role, branch_id, is_active')
        .eq('id', userId)
        .maybeSingle<ProfileRow>();

      if (fetchError) {
        throw new Error(`Failed to load target profile: ${fetchError.message}`);
      }
      if (!existing) {
        return null;
      }

      const updateFields: Record<string, unknown> = {};
      if (patch.role !== undefined) updateFields.role = patch.role;
      if (patch.branch_id !== undefined) updateFields.branch_id = patch.branch_id;
      if (patch.is_active !== undefined) updateFields.is_active = patch.is_active;
      if (patch.full_name !== undefined) updateFields.full_name = patch.full_name;
      if (patch.phone !== undefined) updateFields.phone = patch.phone;
      if (patch.date_of_birth !== undefined) updateFields.date_of_birth = patch.date_of_birth;
      if (patch.gender !== undefined) updateFields.gender = patch.gender;
      if (patch.address !== undefined) updateFields.address = patch.address;
      if (patch.emergency_contact !== undefined) updateFields.emergency_contact = patch.emergency_contact;
      if (patch.job_title !== undefined) updateFields.job_title = patch.job_title;
      if (patch.hired_at !== undefined) updateFields.hired_at = patch.hired_at;
      if (patch.notes !== undefined) updateFields.notes = patch.notes;

      const { data: updated, error: updateError } = await supabase
        .from('profiles')
        .update(updateFields)
        .eq('id', userId)
        .select('id, role, branch_id, is_active')
        .single<ProfileRow>();

      if (updateError || !updated) {
        if (updateError?.message?.includes('last active admin')) {
          throw new AdminUserDomainError(
            409,
            'LAST_ADMIN_FORBIDDEN',
            'Cannot demote or deactivate the last active admin',
          );
        }
        throw new Error(`Failed to update profile: ${updateError?.message ?? 'unknown'}`);
      }

      if (patch.is_active === false || patch.is_active === true) {
        const banDuration = patch.is_active === false ? '876000h' : 'none';
        const { error: banError } = await supabase.auth.admin.updateUserById(userId, {
          ban_duration: banDuration,
        });

        if (banError) {
          await supabase
            .from('profiles')
            .update({
              role: existing.role,
              branch_id: existing.branch_id,
              is_active: existing.is_active,
            })
            .eq('id', userId);
          throw new UpstreamAuthError(`Failed to update auth ban status: ${banError.message}`);
        }

        if (patch.is_active === false) {
          const { error: offboardError } = await supabase.rpc('offboard_employee', {
            p_user_id: userId,
            p_reason: 'Admin deactivated account via /admin/users',
          });
          if (offboardError) {
            throw new UpstreamAuthError(`Failed to offboard employee: ${offboardError.message}`);
          }
        }
      }

      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'ADMIN_UPDATE_USER_ACCESS',
        entity: 'profiles',
        entity_id: userId,
        old_data: {
          role: existing.role,
          branch_id: existing.branch_id,
          is_active: existing.is_active,
        },
        new_data: {
          role: updated.role,
          branch_id: updated.branch_id,
          is_active: updated.is_active,
        },
      });

      return updated;
    },
  };

  return { authVerifier, adminUserService };
}

export function createSupabaseAdminClients(
  supabaseUrl: string,
  serviceRoleKey: string,
  supabaseAnonKey?: string,
): { authVerifier: AuthVerifier; adminUserService: AdminUserService } {
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  const base = createAdminServicesFromClient(supabase as unknown as SupabaseAdminLikeClient);
  const cccdSecret = process.env.CCCD_ENCRYPTION_KEY || serviceRoleKey;

  async function writeAudit(entry: AuditRecordInput): Promise<void> {
    const { error } = await supabase.from('audit_log').insert({
      ...entry,
      old_data: scrubAuditJson(entry.old_data),
      new_data: scrubAuditJson(entry.new_data),
    });
    if (error) {
      throw new Error(`Audit log write failed: ${error.message}`);
    }
  }

  async function assertNotLastActiveAdmin(targetId: string): Promise<void> {
    const { data: target, error: targetErr } = await supabase
      .from('profiles')
      .select('id, role, is_active, deleted_at')
      .eq('id', targetId)
      .maybeSingle<{ id: string; role: AppRole; is_active: boolean; deleted_at: string | null }>();

    if (targetErr) {
      throw new Error(`Failed to check target profile: ${targetErr.message}`);
    }
    if (!target) {
      throw new AdminUserDomainError(404, 'NOT_FOUND', 'User not found');
    }
    if (target.role === 'admin' && target.is_active && !target.deleted_at) {
      const { count, error: countErr } = await supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'admin')
        .eq('is_active', true)
        .is('deleted_at', null)
        .neq('id', targetId);

      if (countErr) {
        throw new Error(`Failed to verify active admin count: ${countErr.message}`);
      }
      if ((count ?? 0) === 0) {
        throw new AdminUserDomainError(
          409,
          'LAST_ADMIN_FORBIDDEN',
          'Không thể hạ quyền, khóa hoặc xóa quản trị viên hoạt động cuối cùng',
        );
      }
    }
  }

  async function upsertCccd(userId: string, plainCccd: string): Promise<void> {
    const { encrypted, last4 } = encryptCccd(plainCccd, cccdSecret);
    const { error } = await supabase.from('employee_sensitive_profiles').upsert(
      {
        user_id: userId,
        cccd_encrypted: encrypted,
        cccd_last4: last4,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );
    if (error) {
      throw new Error(`Failed to store sensitive profile: ${error.message}`);
    }
  }

  async function upsertInitialContract(
    actorId: string,
    userId: string,
    branchId: string,
    contract: ContractInput,
  ): Promise<void> {
    const effectiveFrom = contract.effective_from ?? new Date().toISOString().slice(0, 10);
    // Close any open-ended contract before effectiveFrom if updating
    await supabase
      .from('employment_contracts')
      .update({ effective_to: effectiveFrom })
      .eq('user_id', userId)
      .is('effective_to', null)
      .lt('effective_from', effectiveFrom);

    const { error } = await supabase.from('employment_contracts').insert({
      user_id: userId,
      branch_id: branchId,
      contract_type: contract.contract_type,
      pay_type: contract.pay_type,
      base_rate_vnd: contract.base_rate_vnd,
      effective_from: effectiveFrom,
      note: contract.note ?? null,
      created_by: actorId,
    });
    if (error) {
      throw new Error(`Failed to save employment contract: ${error.message}`);
    }
  }

  const authVerifier: AuthVerifier = {
    ...base.authVerifier,
    async verifyBearerToken(token: string) {
      const actor = await base.authVerifier.verifyBearerToken(token);
      if (!actor?.isActive) return null;
      const scoped = createClient(supabaseUrl, supabaseAnonKey || serviceRoleKey, {
        auth:{autoRefreshToken:false,persistSession:false},
        global:{headers:{Authorization:`Bearer ${token}`}},
      });
      const context = await scoped.rpc('get_my_role_context');
      return context.error || !context.data ? null : {...actor,role:context.data.role as AppRole,branchId:context.data.branch_id};
    },
    async verifyPassword(email: string, password: string): Promise<boolean> {
      const verifyClient = createClient(supabaseUrl, supabaseAnonKey || serviceRoleKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      });
      const { data, error } = await verifyClient.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error || !data.user) return false;
      await verifyClient.auth.signOut().catch(() => undefined);
      return true;
    },
  };

  const adminUserService: AdminUserService = {
    ...base.adminUserService,

    async listUsers(actor?: AuthActor, query?: ListUsersQuery): Promise<ListUsersResult> {
      const isManager = actor?.role === 'manager';
      let profilesQuery = supabase
        .from('profiles')
        .select(
          'id, full_name, phone, date_of_birth, gender, address, emergency_contact, job_title, hired_at, notes, role, branch_id, is_active, approval_status, created_by, permission_template, must_change_password, initial_password_expires_at, suspended_until, suspend_reason, locked_at, offboarded_at, deleted_at, created_at',
        )
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      if (isManager) {
        if (!actor.branchId) {
          return { users: [], total: 0, page: query?.page ?? 1, page_size: query?.page_size ?? 20 };
        }
        profilesQuery = profilesQuery.eq('branch_id', actor.branchId);
      } else if (query?.branch_id) {
        profilesQuery = profilesQuery.eq('branch_id', query.branch_id);
      }

      if (query?.role) {
        profilesQuery = profilesQuery.eq('role', query.role);
      }

      const [profilesRes, branchesRes, authUsersRes, sensitiveRes, contractsRes] = await Promise.all([
        profilesQuery,
        supabase.from('branches').select('id, name'),
        supabase.auth.admin.listUsers({ page: 1, perPage: 500 }),
        isManager
          ? Promise.resolve({ data: [], error: null })
          : supabase.from('employee_sensitive_profiles').select('user_id, cccd_last4'),
        isManager
          ? Promise.resolve({ data: [], error: null })
          : supabase
              .from('employment_contracts')
              .select('id, user_id, contract_type, pay_type, base_rate_vnd, effective_from, effective_to')
              .order('effective_from', { ascending: false }),
      ]);

      if (profilesRes.error) {
        throw new Error(`Failed to list profiles: ${profilesRes.error.message}`);
      }

      const branchMap = new Map<string, string>();
      for (const b of (branchesRes.data ?? []) as Array<{ id: string; name: string }>) {
        branchMap.set(b.id, b.name);
      }

      const authMap = new Map<string, { email: string | null; lastSignInAt: string | null }>();
      if (!authUsersRes.error && authUsersRes.data?.users) {
        for (const u of authUsersRes.data.users) {
          authMap.set(u.id, {
            email: u.email ?? null,
            lastSignInAt: u.last_sign_in_at ?? null,
          });
        }
      }

      const cccdMap = new Map<string, string | null>();
      if (!sensitiveRes.error && sensitiveRes.data) {
        for (const s of sensitiveRes.data as Array<{ user_id: string; cccd_last4: string | null }>) {
          cccdMap.set(s.user_id, maskCccd(s.cccd_last4));
        }
      }

      const contractMap = new Map<string, UserContractSummary>();
      if (!contractsRes.error && contractsRes.data) {
        for (const c of contractsRes.data as Array<UserContractSummary & { user_id: string }>) {
          if (!contractMap.has(c.user_id)) {
            contractMap.set(c.user_id, {
              id: c.id,
              contract_type: c.contract_type,
              pay_type: c.pay_type,
              base_rate_vnd: c.base_rate_vnd,
              effective_from: c.effective_from,
              effective_to: c.effective_to,
            });
          }
        }
      }

      const rows = (profilesRes.data ?? []) as Array<ProfileRow & { created_at: string }>;

      let items: AdminUserListItem[] = rows.map((row) => {
        const authInfo = authMap.get(row.id);
        const status = computeAccountStatus({
          is_active: row.is_active,
          approval_status: row.approval_status,
          offboarded_at: row.offboarded_at,
          locked_at: row.locked_at,
          suspended_until: row.suspended_until,
          suspend_reason: row.suspend_reason,
          must_change_password: row.must_change_password,
          initial_password_expires_at: row.initial_password_expires_at,
          last_sign_in_at: authInfo?.lastSignInAt ?? null,
        });
        return {
          id: row.id,
          email: authInfo?.email ?? null,
          full_name: row.full_name ?? '',
          phone: row.phone ?? null,
          date_of_birth: row.date_of_birth ?? null,
          gender: row.gender ?? null,
          cccd_masked: isManager ? null : (cccdMap.get(row.id) ?? null),
          address: row.address ?? null,
          emergency_contact: row.emergency_contact ?? null,
          job_title: row.job_title ?? null,
          hired_at: row.hired_at ?? null,
          notes: isManager ? null : (row.notes ?? null),
          role: row.role,
          branch_id: row.branch_id,
          branch_name: row.branch_id ? (branchMap.get(row.branch_id) ?? null) : null,
          is_active: row.is_active,
          status,
          approval_status: row.approval_status ?? 'approved',
          created_by: row.created_by ?? null,
          permission_template: row.permission_template ?? 'standard',
          must_change_password: Boolean(row.must_change_password),
          initial_password_expires_at: row.initial_password_expires_at ?? null,
          suspended_until: row.suspended_until ?? null,
          suspend_reason: row.suspend_reason ?? null,
          locked_at: row.locked_at ?? null,
          offboarded_at: row.offboarded_at ?? null,
          deleted_at: row.deleted_at ?? null,
          contract: isManager ? null : (contractMap.get(row.id) ?? null),
          created_at: row.created_at,
        };
      });

      if (query?.status) {
        items = items.filter((u) => u.status === query.status);
      }

      if (query?.q && query.q.trim()) {
        const q = query.q.trim().toLowerCase();
        items = items.filter(
          (u) =>
            u.full_name.toLowerCase().includes(q) ||
            (u.email ?? '').toLowerCase().includes(q) ||
            (u.phone ?? '').toLowerCase().includes(q) ||
            (u.job_title ?? '').toLowerCase().includes(q),
        );
      }

      const total = items.length;
      const page = Math.max(1, query?.page ?? 1);
      const pageSize = Math.min(100, Math.max(1, query?.page_size ?? 20));
      const start = (page - 1) * pageSize;
      const paged = items.slice(start, start + pageSize);

      return {
        users: paged,
        total,
        page,
        page_size: pageSize,
      };
    },

    async getUserDetail(actor: AuthActor, userId: string): Promise<AdminUserDetail | null> {
      const isManager = actor.role === 'manager';
      const { data: row, error } = await supabase
        .from('profiles')
        .select(
          'id, full_name, phone, date_of_birth, gender, address, emergency_contact, job_title, hired_at, notes, role, branch_id, is_active, must_change_password, suspended_until, suspend_reason, locked_at, offboarded_at, deleted_at, created_at',
        )
        .eq('id', userId)
        .maybeSingle<ProfileRow & { created_at: string }>();

      if (error) {
        throw new Error(`Failed to load user detail: ${error.message}`);
      }
      if (!row || (isManager && row.deleted_at)) {
        return null;
      }
      if (isManager && row.branch_id !== actor.branchId) {
        throw new AdminUserDomainError(403, 'FORBIDDEN', 'Cannot access user outside your branch');
      }

      const [authRes, branchRes, sensitiveRes, contractRes, auditRes] = await Promise.all([
        supabase.auth.admin.getUserById(userId),
        row.branch_id
          ? supabase.from('branches').select('name').eq('id', row.branch_id).maybeSingle<{ name: string }>()
          : Promise.resolve({ data: null, error: null }),
        isManager
          ? Promise.resolve({ data: null, error: null })
          : supabase
              .from('employee_sensitive_profiles')
              .select('cccd_last4')
              .eq('user_id', userId)
              .maybeSingle<{ cccd_last4: string | null }>(),
        isManager
          ? Promise.resolve({ data: null, error: null })
          : supabase
              .from('employment_contracts')
              .select('id, contract_type, pay_type, base_rate_vnd, effective_from, effective_to')
              .eq('user_id', userId)
              .order('effective_from', { ascending: false })
              .limit(1)
              .maybeSingle<UserContractSummary>(),
        isManager
          ? Promise.resolve({ data: [], error: null })
          : supabase
              .from('audit_log')
              .select('id, at, actor, actor_role, action, entity, entity_id, old_data, new_data')
              .eq('entity', 'profiles')
              .eq('entity_id', userId)
              .order('at', { ascending: false })
              .limit(50),
      ]);

      const authUser = authRes.data?.user ?? null;
      const status = computeAccountStatus({
        is_active: row.is_active,
        offboarded_at: row.offboarded_at,
        locked_at: row.locked_at,
        suspended_until: row.suspended_until,
        suspend_reason: row.suspend_reason,
        must_change_password: row.must_change_password,
        last_sign_in_at: authUser?.last_sign_in_at ?? null,
      });

      const auditHistory: AuditHistoryEntry[] = ((auditRes.data ?? []) as AuditHistoryEntry[]).map((a) => ({
        ...a,
        old_data: scrubAuditJson(a.old_data),
        new_data: scrubAuditJson(a.new_data),
      }));

      return {
        id: row.id,
        email: authUser?.email ?? null,
        full_name: row.full_name ?? '',
        phone: row.phone ?? null,
        date_of_birth: row.date_of_birth ?? null,
        gender: row.gender ?? null,
        cccd_masked: isManager ? null : maskCccd(sensitiveRes.data?.cccd_last4),
        address: row.address ?? null,
        emergency_contact: row.emergency_contact ?? null,
        job_title: row.job_title ?? null,
        hired_at: row.hired_at ?? null,
        notes: isManager ? null : (row.notes ?? null),
        role: row.role,
        branch_id: row.branch_id,
        branch_name: branchRes.data?.name ?? null,
        is_active: row.is_active,
        status,
        must_change_password: Boolean(row.must_change_password),
        suspended_until: row.suspended_until ?? null,
        suspend_reason: row.suspend_reason ?? null,
        locked_at: row.locked_at ?? null,
        offboarded_at: row.offboarded_at ?? null,
        deleted_at: row.deleted_at ?? null,
        contract: isManager ? null : (contractRes.data ?? null),
        created_at: row.created_at,
        audit_history: auditHistory,
      };
    },

    async createUser(actor: AuthActor, input: CreateUserInput): Promise<CreatedUser> {
      const created = await base.adminUserService.createUser(actor, input);
      if (input.cccd) {
        await upsertCccd(created.id, input.cccd);
      }
      if (input.contract) {
        await upsertInitialContract(actor.id, created.id, input.branch_id, input.contract);
      }
      return created;
    },

    async updateUserAccess(
      actor: AuthActor,
      userId: string,
      patch: UpdateUserAccessInput,
    ): Promise<UpdatedUserAccess | null> {
      if (patch.role !== undefined && patch.role !== 'admin') {
        await assertNotLastActiveAdmin(userId);
      }
      if (patch.is_active === false) {
        await assertNotLastActiveAdmin(userId);
      }

      const updated = await base.adminUserService.updateUserAccess(actor, userId, patch);
      if (!updated) return null;

      if (patch.cccd) {
        await upsertCccd(userId, patch.cccd);
        await writeAudit({
          actor: actor.id,
          actor_role: actor.role,
          source: 'service',
          action: 'ADMIN_UPDATE_CCCD',
          entity: 'profiles',
          entity_id: userId,
          old_data: null,
          new_data: { cccd_updated: true, cccd_last4: patch.cccd.replace(/\s+/g, '').slice(-4) },
        });
      }

      if (patch.contract && updated.branch_id) {
        await upsertInitialContract(actor.id, userId, updated.branch_id, patch.contract);
        await writeAudit({
          actor: actor.id,
          actor_role: actor.role,
          source: 'service',
          action: 'ADMIN_UPDATE_CONTRACT',
          entity: 'profiles',
          entity_id: userId,
          old_data: null,
          new_data: {
            contract_type: patch.contract.contract_type,
            pay_type: patch.contract.pay_type,
          },
        });
      }

      return updated;
    },

    async suspendUser(actor: AuthActor, userId: string, input: SuspendUserInput): Promise<void> {
      await assertNotLastActiveAdmin(userId);
      const { error } = await supabase
        .from('profiles')
        .update({
          is_active: false,
          suspend_reason: input.reason,
          suspended_until: input.suspended_until ?? null,
        })
        .eq('id', userId);
      if (error) {
        throw new Error(`Failed to suspend user: ${error.message}`);
      }

      const { error: revokeErr } = await supabase.rpc('admin_revoke_user_sessions', {
        p_user_id: userId,
      });
      if (revokeErr) {
        throw new UpstreamAuthError(`Failed to revoke user sessions: ${revokeErr.message}`);
      }

      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'ADMIN_SUSPEND_USER',
        entity: 'profiles',
        entity_id: userId,
        old_data: { is_active: true },
        new_data: {
          is_active: false,
          suspend_reason: input.reason,
          suspended_until: input.suspended_until ?? null,
        },
      });
    },

    async lockUser(actor: AuthActor, userId: string, reason?: string): Promise<void> {
      await assertNotLastActiveAdmin(userId);
      const lockedAt = new Date().toISOString();
      const { error: banError } = await supabase.auth.admin.updateUserById(userId, {
        ban_duration: '876000h',
      });
      if (banError) {
        throw new UpstreamAuthError(`Failed to ban auth user: ${banError.message}`);
      }

      const { error } = await supabase
        .from('profiles')
        .update({
          is_active: false,
          locked_at: lockedAt,
          suspend_reason: reason ?? null,
        })
        .eq('id', userId);
      if (error) {
        throw new Error(`Failed to lock profile: ${error.message}`);
      }

      await supabase.rpc('admin_revoke_user_sessions', { p_user_id: userId });

      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'ADMIN_LOCK_USER',
        entity: 'profiles',
        entity_id: userId,
        old_data: { is_active: true },
        new_data: { is_active: false, locked_at: lockedAt, reason: reason ?? null },
      });
    },

    async unlockUser(actor: AuthActor, userId: string): Promise<void> {
      const { error: unbanError } = await supabase.auth.admin.updateUserById(userId, {
        ban_duration: 'none',
      });
      if (unbanError) {
        throw new UpstreamAuthError(`Failed to unban auth user: ${unbanError.message}`);
      }

      const { error } = await supabase
        .from('profiles')
        .update({
          is_active: true,
          locked_at: null,
          suspended_until: null,
          suspend_reason: null,
        })
        .eq('id', userId);
      if (error) {
        throw new Error(`Failed to unlock profile: ${error.message}`);
      }

      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'ADMIN_UNLOCK_USER',
        entity: 'profiles',
        entity_id: userId,
        old_data: { is_active: false },
        new_data: { is_active: true, locked_at: null, suspended_until: null },
      });
    },

    async resetPassword(
      actor: AuthActor,
      userId: string,
      mode: 'temp_password' | 'email',
    ): Promise<ResetPasswordResult> {
      const { data: userRes, error: userErr } = await supabase.auth.admin.getUserById(userId);
      if (userErr || !userRes.user) {
        throw new AdminUserDomainError(404, 'NOT_FOUND', 'User not found');
      }

      if (mode === 'email') {
        const email = userRes.user.email;
        if (!email) {
          throw new AdminUserDomainError(400, 'VALIDATION_ERROR', 'User has no email address');
        }
        const { error: linkErr } = await supabase.auth.resetPasswordForEmail(email);
        if (linkErr) {
          throw new UpstreamAuthError(`Failed to send reset email: ${linkErr.message}`);
        }
        await writeAudit({
          actor: actor.id,
          actor_role: actor.role,
          source: 'service',
          action: 'ADMIN_RESET_PASSWORD_EMAIL',
          entity: 'profiles',
          entity_id: userId,
          old_data: null,
          new_data: { mode: 'email' },
        });
        return { mode: 'email', sent: true };
      }

      const tempPassword = generateTemporaryPassword(18);
      const { error: updateErr } = await supabase.auth.admin.updateUserById(userId, {
        password: tempPassword,
      });
      if (updateErr) {
        throw new UpstreamAuthError(`Failed to reset password: ${updateErr.message}`);
      }

      await supabase
        .from('profiles')
        .update({ must_change_password: true })
        .eq('id', userId);
      await supabase.rpc('admin_revoke_user_sessions', { p_user_id: userId });

      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'ADMIN_RESET_PASSWORD_TEMP',
        entity: 'profiles',
        entity_id: userId,
        old_data: null,
        new_data: { mode: 'temp_password', must_change_password: true },
      });

      return { mode: 'temp_password', temporary_password: tempPassword };
    },

    async forceLogout(actor: AuthActor, userId: string): Promise<void> {
      const { error } = await supabase.rpc('admin_revoke_user_sessions', { p_user_id: userId });
      if (error) {
        throw new UpstreamAuthError(`Failed to force logout: ${error.message}`);
      }
      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'ADMIN_FORCE_LOGOUT',
        entity: 'profiles',
        entity_id: userId,
        old_data: null,
        new_data: { sessions_revoked: true },
      });
    },

    async resetMfa(actor: AuthActor, userId: string): Promise<{ deleted_factors: number }> {
      const { data, error } = await supabase.rpc('admin_reset_user_mfa', { p_user_id: userId });
      if (error) {
        throw new UpstreamAuthError(`Failed to reset MFA: ${error.message}`);
      }
      const deletedCount = typeof data === 'number' ? data : 0;
      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'ADMIN_RESET_MFA',
        entity: 'profiles',
        entity_id: userId,
        old_data: null,
        new_data: { deleted_factors: deletedCount },
      });
      return { deleted_factors: deletedCount };
    },

    async offboardUser(actor: AuthActor, userId: string, reason?: string): Promise<void> {
      await assertNotLastActiveAdmin(userId);
      const { error: banErr } = await supabase.auth.admin.updateUserById(userId, {
        ban_duration: '876000h',
      });
      if (banErr) {
        throw new UpstreamAuthError(`Failed to ban auth user: ${banErr.message}`);
      }

      const { error } = await supabase.rpc('offboard_employee', {
        p_user_id: userId,
        p_reason: reason ?? 'Nghỉ việc (Admin thao tác)',
      });
      if (error) {
        throw new UpstreamAuthError(`Failed to offboard employee: ${error.message}`);
      }
    },

    async softDeleteUser(actor: AuthActor, userId: string, reason?: string): Promise<void> {
      await assertNotLastActiveAdmin(userId);
      const deletedAt = new Date().toISOString();

      await supabase.auth.admin.updateUserById(userId, { ban_duration: '876000h' });
      await supabase.rpc('offboard_employee', {
        p_user_id: userId,
        p_reason: reason ?? 'Xóa mềm tài khoản',
      });

      const { error } = await supabase
        .from('profiles')
        .update({
          is_active: false,
          deleted_at: deletedAt,
        })
        .eq('id', userId);
      if (error) {
        throw new Error(`Failed to soft delete user: ${error.message}`);
      }

      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'ADMIN_SOFT_DELETE_USER',
        entity: 'profiles',
        entity_id: userId,
        old_data: { deleted_at: null },
        new_data: { deleted_at: deletedAt, is_active: false, reason: reason ?? null },
      });
    },

    async hardDeleteUser(actor: AuthActor, userId: string, confirmEmail: string): Promise<void> {
      await assertNotLastActiveAdmin(userId);
      const { data: userRes, error: userErr } = await supabase.auth.admin.getUserById(userId);
      if (userErr || !userRes.user) {
        throw new AdminUserDomainError(404, 'NOT_FOUND', 'User not found');
      }
      const actualEmail = (userRes.user.email ?? '').trim().toLowerCase();
      if (!actualEmail || actualEmail !== confirmEmail.trim().toLowerCase()) {
        throw new AdminUserDomainError(
          400,
          'EMAIL_CONFIRM_MISMATCH',
          'Email xác nhận không khớp với tài khoản cần xóa vĩnh viễn',
        );
      }

      // Check business data across core operational tables
      const [orders, punches, payslips, shifts, contracts] = await Promise.all([
        supabase.from('orders').select('id', { count: 'exact', head: true }).eq('created_by', userId),
        supabase.from('attendance_punches').select('id', { count: 'exact', head: true }).eq('user_id', userId),
        supabase.from('payslips').select('id', { count: 'exact', head: true }).eq('user_id', userId),
        supabase.from('shifts').select('id', { count: 'exact', head: true }).eq('user_id', userId),
        supabase.from('employment_contracts').select('id', { count: 'exact', head: true }).eq('user_id', userId),
      ]);

      const totalRecords =
        (orders.count ?? 0) +
        (punches.count ?? 0) +
        (payslips.count ?? 0) +
        (shifts.count ?? 0) +
        (contracts.count ?? 0);

      if (totalRecords > 0) {
        throw new AdminUserDomainError(
          409,
          'USER_HAS_BUSINESS_DATA',
          'Không thể xóa vĩnh viễn vì nhân sự đã phát sinh dữ liệu nghiệp vụ (đơn hàng, chấm công, ca làm, hợp đồng hoặc lương). Vui lòng dùng Xóa mềm.',
        );
      }

      const { error: delAuthErr } = await supabase.auth.admin.deleteUser(userId);
      if (delAuthErr) {
        throw new UpstreamAuthError(`Failed to delete auth user: ${delAuthErr.message}`);
      }

      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'ADMIN_HARD_DELETE_USER',
        entity: 'profiles',
        entity_id: userId,
        old_data: { id: userId },
        new_data: { hard_deleted: true },
      });
    },
  };

  return { authVerifier, adminUserService };
}
