import type { SupabaseClient } from '@supabase/supabase-js';
import {
  AdminUserDomainError,
  type AdminUserService,
  type AppRole,
  type AuthActor,
  type BulkImportResult,
  type BulkImportRowInput,
  type CreatedUser,
  type CreateUserInput,
  type InviteStatus,
  type ManagerActionRequestItem,
} from './admin-users.js';
import type { AppSettingsService } from './app-settings.js';
import { generateTemporaryPassword } from './cccd-crypto.js';
import type { EmailProvider } from './email-provider.js';
import {
  assertCreateUserPayloadInScope,
  assertManagerTargetStaffInBranch,
  getBulkImportLimit,
} from './user-permission-matrix.js';

export interface ExtendedAdminUsersDeps {
  supabase: SupabaseClient;
  baseService: AdminUserService;
  appSettingsService: AppSettingsService;
  emailProvider: EmailProvider;
  webBaseUrl: string;
  appDownloadUrl?: string;
}

export function attachExtendedAdminUserMethods(deps: ExtendedAdminUsersDeps): AdminUserService {
  const { supabase, baseService, appSettingsService, emailProvider, webBaseUrl, appDownloadUrl } = deps;
  const cleanWebBase = webBaseUrl.replace(/\/+$/, '');

  async function writeAudit(
    actor: AuthActor,
    action: string,
    entity: string,
    entityId: string,
    oldData: Record<string, unknown> | null,
    newData: Record<string, unknown> | null,
  ): Promise<void> {
    await supabase.from('audit_log').insert({
      actor: actor.id,
      actor_role: actor.role,
      source: 'service',
      action,
      entity,
      entity_id: entityId,
      old_data: oldData,
      new_data: newData,
    });
  }

  async function sendInviteForUser(
    actor: AuthActor,
    userId: string,
    email: string,
    fullName: string,
  ): Promise<{ status: InviteStatus; sent_at: string }> {
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    let confirmUrl = `${cleanWebBase}/auth/confirm`;

    try {
      const linkRes = await supabase.auth.admin.generateLink({
        type: 'magiclink',
        email,
        options: {
          redirectTo: `${cleanWebBase}/auth/confirm`,
        },
      });
      if (!linkRes.error && linkRes.data?.properties?.action_link) {
        confirmUrl = linkRes.data.properties.action_link;
      }
    } catch {
      // fallback to web confirm URL if generateLink unavailable
    }

    let status: InviteStatus = 'sent';
    let lastError: string | null = null;
    const sentAt = new Date().toISOString();

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        await emailProvider.sendInviteEmail({
          to: email,
          fullName,
          shopName: 'Quán Cà Phê Nội Bộ',
          confirmUrl,
          webBaseUrl: cleanWebBase,
          installUrl: `${cleanWebBase}/install`,
          appDownloadUrl,
          expiresHours: 24,
        });
        status = 'sent';
        lastError = null;
        break;
      } catch (err) {
        status = 'failed';
        lastError = err instanceof Error ? err.message.slice(0, 280) : 'Email send failed';
      }
    }

    const { data: existingInv } = await supabase
      .from('user_invites')
      .select('id, resend_count')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle<{ id: string; resend_count: number }>();

    if (existingInv) {
      await supabase
        .from('user_invites')
        .update({
          status,
          sent_at: sentAt,
          expires_at: expiresAt,
          resend_count: existingInv.resend_count + 1,
          last_error: lastError,
          updated_at: sentAt,
        })
        .eq('id', existingInv.id);
    } else {
      await supabase.from('user_invites').insert({
        user_id: userId,
        email,
        invited_by: actor.id,
        status,
        sent_at: sentAt,
        expires_at: expiresAt,
        resend_count: 0,
        last_error: lastError,
      });
    }

    return { status, sent_at: sentAt };
  }

  async function enforceManagerCreateQuota(actor: AuthActor): Promise<void> {
    if (actor.role !== 'manager') return;
    const settings = await appSettingsService.getSettings();
    const now = Date.now();
    const dayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();
    const monthAgo = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();

    const [daily, monthly] = await Promise.all([
      supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('created_by', actor.id)
        .gte('created_at', dayAgo),
      supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('created_by', actor.id)
        .gte('created_at', monthAgo),
    ]);

    if ((daily.count ?? 0) >= settings.manager_daily_create_limit) {
      throw new AdminUserDomainError(
        429,
        'MANAGER_QUOTA_EXCEEDED',
        `Quản lý đã đạt giới hạn tạo tối đa ${settings.manager_daily_create_limit} tài khoản/ngày`,
      );
    }
    if ((monthly.count ?? 0) >= settings.manager_monthly_create_limit) {
      throw new AdminUserDomainError(
        429,
        'MANAGER_QUOTA_EXCEEDED',
        `Quản lý đã đạt giới hạn tạo tối đa ${settings.manager_monthly_create_limit} tài khoản/tháng`,
      );
    }
  }

  return {
    ...baseService,

    async getTargetAccessMeta(userId: string) {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, role, branch_id, created_by')
        .eq('id', userId)
        .maybeSingle<{ id: string; role: AppRole; branch_id: string | null; created_by: string | null }>();
      if (error || !data) return null;
      return data;
    },

    async createUser(actor: AuthActor, input: CreateUserInput): Promise<CreatedUser> {
      const isManager = actor.role === 'manager';
      await enforceManagerCreateQuota(actor);

      const settings = await appSettingsService.getSettings();
      const defaultPw = await appSettingsService.getEffectiveDefaultPassword();

      let effectivePassword: string;
      let usedDefaultPassword = false;
      if (isManager) {
        if (defaultPw) {
          effectivePassword = defaultPw;
          usedDefaultPassword = true;
        } else {
          effectivePassword = generateTemporaryPassword(18);
        }
      } else if (input.password) {
        effectivePassword = input.password;
      } else if (defaultPw) {
        effectivePassword = defaultPw;
        usedDefaultPassword = true;
      } else {
        effectivePassword = generateTemporaryPassword(18);
      }

      const requiresApproval = isManager && settings.manager_create_requires_approval;
      const mustChangePassword = isManager ? true : (input.must_change_password ?? true);
      const expiryDays = isManager
        ? settings.initial_password_expiry_days || 7
        : (input.initial_password_expires_days ?? settings.initial_password_expiry_days);
      const expiresAt =
        mustChangePassword && expiryDays > 0
          ? new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000).toISOString()
          : null;

      const created = await baseService.createUser(actor, {
        ...input,
        password: effectivePassword,
        must_change_password: mustChangePassword,
      });

      // Apply G1/G2/G3 metadata columns on profiles
      const extraProfileUpdate: Record<string, unknown> = {
        created_by: actor.id,
        must_change_password: mustChangePassword,
        initial_password_expires_at: expiresAt,
        permission_template: input.permission_template ?? 'standard',
        ...(input.custom_permissions ? { custom_permissions: input.custom_permissions } : {}),
        ...(requiresApproval ? { approval_status: 'pending', is_active: false } : { approval_status: 'approved' }),
      };

      await supabase.from('profiles').update(extraProfileUpdate).eq('id', created.id);

      if (requiresApproval) {
        // Ban until admin approves so pending user cannot sign in
        await supabase.auth.admin.updateUserById(created.id, { ban_duration: '876000h' });
      }

      // G4: Send invite email unless pending approval or admin ticked activate_immediately
      let inviteStatus: InviteStatus | 'skipped' = 'skipped';
      if (!requiresApproval && !input.activate_immediately) {
        const res = await sendInviteForUser(actor, created.id, input.email, input.full_name);
        inviteStatus = res.status;
      }

      // Manager must NOT see default system password; admin sees initial password once
      const shouldReturnTempPw =
        (!isManager && !input.password) || (isManager && !usedDefaultPassword);

      return {
        ...created,
        is_active: !requiresApproval,
        approval_status: requiresApproval ? 'pending' : 'approved',
        must_change_password: mustChangePassword,
        invite_status: inviteStatus,
        ...(shouldReturnTempPw ? { temporary_password: effectivePassword } : {}),
      };
    },

    async approveUser(actor: AuthActor, userId: string): Promise<void> {
      const { data: target, error } = await supabase
        .from('profiles')
        .select('id, full_name, approval_status')
        .eq('id', userId)
        .maybeSingle<{ id: string; full_name: string; approval_status: string }>();

      if (error || !target) {
        throw new AdminUserDomainError(404, 'NOT_FOUND', 'User not found');
      }

      await supabase.auth.admin.updateUserById(userId, { ban_duration: 'none' });

      const nowIso = new Date().toISOString();
      const { error: updErr } = await supabase
        .from('profiles')
        .update({
          approval_status: 'approved',
          is_active: true,
          approved_by: actor.id,
          approved_at: nowIso,
          rejection_reason: null,
        })
        .eq('id', userId);

      if (updErr) {
        throw new Error(`Failed to approve user: ${updErr.message}`);
      }

      const authRes = await supabase.auth.admin.getUserById(userId);
      const email = authRes.data?.user?.email;
      if (email) {
        await sendInviteForUser(actor, userId, email, target.full_name);
      }

      await writeAudit(
        actor,
        'ADMIN_APPROVE_USER',
        'profiles',
        userId,
        { approval_status: target.approval_status, is_active: false },
        { approval_status: 'approved', is_active: true, approved_at: nowIso },
      );
    },

    async rejectUser(actor: AuthActor, userId: string, reason: string): Promise<void> {
      const { data: target, error } = await supabase
        .from('profiles')
        .select('id, approval_status')
        .eq('id', userId)
        .maybeSingle<{ id: string; approval_status: string }>();
      if (error || !target) {
        throw new AdminUserDomainError(404, 'NOT_FOUND', 'User not found');
      }

      const { error: updErr } = await supabase
        .from('profiles')
        .update({
          approval_status: 'rejected',
          is_active: false,
          rejection_reason: reason,
        })
        .eq('id', userId);
      if (updErr) {
        throw new Error(`Failed to reject user: ${updErr.message}`);
      }

      await writeAudit(
        actor,
        'ADMIN_REJECT_USER',
        'profiles',
        userId,
        { approval_status: target.approval_status },
        { approval_status: 'rejected', rejection_reason: reason },
      );
    },

    async requestManagerAction(
      actor: AuthActor,
      userId: string,
      actionKind: 'lock' | 'offboard',
      reason: string,
    ): Promise<ManagerActionRequestItem> {
      const meta = await this.getTargetAccessMeta?.(userId);
      if (!meta || !meta.branch_id) {
        throw new AdminUserDomainError(404, 'NOT_FOUND', 'User not found');
      }
      assertManagerTargetStaffInBranch(actor, meta);

      const { data, error } = await supabase
        .from('manager_action_requests')
        .insert({
          branch_id: meta.branch_id,
          target_user_id: userId,
          requested_by: actor.id,
          action_kind: actionKind,
          reason,
        })
        .select('*')
        .single<ManagerActionRequestItem>();

      if (error || !data) {
        throw new Error(`Failed to create action request: ${error?.message ?? 'unknown'}`);
      }

      await writeAudit(actor, 'MANAGER_REQUEST_ACTION', 'manager_action_requests', data.id, null, {
        target_user_id: userId,
        action_kind: actionKind,
        reason,
      });

      return data;
    },

    async listManagerActionRequests(actor: AuthActor): Promise<ManagerActionRequestItem[]> {
      let q = supabase
        .from('manager_action_requests')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (actor.role === 'manager') {
        if (!actor.branchId) return [];
        q = q.eq('branch_id', actor.branchId);
      }
      const { data, error } = await q;
      if (error) {
        throw new Error(`Failed to list action requests: ${error.message}`);
      }
      return (data ?? []) as ManagerActionRequestItem[];
    },

    async resolveManagerActionRequest(
      actor: AuthActor,
      requestId: string,
      decision: 'approved' | 'rejected',
      note?: string,
    ): Promise<void> {
      const { data: reqRow, error } = await supabase
        .from('manager_action_requests')
        .select('*')
        .eq('id', requestId)
        .maybeSingle<ManagerActionRequestItem>();
      if (error || !reqRow) {
        throw new AdminUserDomainError(404, 'NOT_FOUND', 'Action request not found');
      }

      if (decision === 'approved') {
        if (reqRow.action_kind === 'lock') {
          await baseService.lockUser?.(actor, reqRow.target_user_id, note || reqRow.reason);
        } else {
          await baseService.offboardUser?.(actor, reqRow.target_user_id, note || reqRow.reason);
        }
      }

      await supabase
        .from('manager_action_requests')
        .update({
          status: decision,
          resolved_by: actor.id,
          resolved_at: new Date().toISOString(),
          resolution_note: note ?? null,
        })
        .eq('id', requestId);

      await writeAudit(actor, 'ADMIN_RESOLVE_ACTION_REQUEST', 'manager_action_requests', requestId, {
        status: reqRow.status,
      }, {
        status: decision,
        resolution_note: note ?? null,
      });
    },

    async resendInvite(
      actor: AuthActor,
      userId: string,
    ): Promise<{ status: InviteStatus; sent_at: string }> {
      const { data: profile, error } = await supabase
        .from('profiles')
        .select('id, full_name, role, branch_id, created_by')
        .eq('id', userId)
        .maybeSingle<{
          id: string;
          full_name: string;
          role: AppRole;
          branch_id: string | null;
          created_by: string | null;
        }>();
      if (error || !profile) {
        throw new AdminUserDomainError(404, 'NOT_FOUND', 'User not found');
      }

      if (actor.role === 'manager') {
        if (profile.created_by !== actor.id) {
          throw new AdminUserDomainError(
            403,
            'FORBIDDEN',
            'Quản lý chỉ được gửi lại lời mời cho nhân viên do chính mình tạo',
          );
        }
        const settings = await appSettingsService.getSettings();
        const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const { count } = await supabase
          .from('audit_log')
          .select('id', { count: 'exact', head: true })
          .eq('actor', actor.id)
          .eq('action', 'RESEND_INVITE')
          .eq('entity_id', userId)
          .gte('at', dayAgo);

        if ((count ?? 0) >= settings.manager_invite_daily_limit) {
          throw new AdminUserDomainError(
            429,
            'INVITE_LIMIT_EXCEEDED',
            `Quản lý chỉ được gửi lại lời mời tối đa ${settings.manager_invite_daily_limit} lần/ngày cho mỗi nhân viên`,
          );
        }
      }

      const authRes = await supabase.auth.admin.getUserById(userId);
      const email = authRes.data?.user?.email;
      if (!email) {
        throw new AdminUserDomainError(400, 'VALIDATION_ERROR', 'User has no email');
      }

      const res = await sendInviteForUser(actor, userId, email, profile.full_name);

      await writeAudit(actor, 'RESEND_INVITE', 'profiles', userId, null, {
        status: res.status,
        sent_at: res.sent_at,
      });

      return res;
    },

    async bulkImportUsers(
      actor: AuthActor,
      rows: BulkImportRowInput[],
      options: { dry_run: boolean; send_invites: boolean },
    ): Promise<BulkImportResult> {
      const limit = getBulkImportLimit(actor.role);
      if (rows.length > limit) {
        throw new AdminUserDomainError(
          400,
          'IMPORT_LIMIT_EXCEEDED',
          `Vai trò ${actor.role} chỉ được nhập tối đa ${limit} dòng/lần`,
        );
      }

      const existingAuth = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const existingEmails = new Set<string>(
        (existingAuth.data?.users ?? [])
          .map((u) => (u.email ?? '').trim().toLowerCase())
          .filter(Boolean),
      );
      const seenInBatch = new Set<string>();

      const errors: Array<{ row: number; email: string; message: string }> = [];
      const validRows: Array<{ index: number; input: CreateUserInput }> = [];

      for (let i = 0; i < rows.length; i += 1) {
        const raw = rows[i]!;
        const email = (raw.email ?? '').trim().toLowerCase();
        const fullName = (raw.full_name ?? '').trim();
        const rowNum = i + 1;

        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          errors.push({ row: rowNum, email, message: 'Email không hợp lệ' });
          continue;
        }
        if (!fullName) {
          errors.push({ row: rowNum, email, message: 'Thiếu họ tên' });
          continue;
        }
        if (seenInBatch.has(email)) {
          errors.push({ row: rowNum, email, message: 'Email trùng lặp trong file nhập' });
          continue;
        }
        if (existingEmails.has(email)) {
          errors.push({ row: rowNum, email, message: 'Email đã tồn tại trong hệ thống' });
          continue;
        }

        const role: AppRole = raw.role ?? 'staff';
        const branchId = raw.branch_id ?? actor.branchId ?? '';
        if (!branchId) {
          errors.push({ row: rowNum, email, message: 'Thiếu chi nhánh' });
          continue;
        }

        try {
          assertCreateUserPayloadInScope(actor, {
            email,
            full_name: fullName,
            phone: raw.phone ?? undefined,
            job_title: raw.job_title ?? undefined,
            role,
            branch_id: branchId,
            permission_template: raw.permission_template,
          });
        } catch (err) {
          errors.push({
            row: rowNum,
            email,
            message: err instanceof Error ? err.message : 'Ngoài phạm vi quyền',
          });
          continue;
        }

        seenInBatch.add(email);
        validRows.push({
          index: rowNum,
          input: {
            email,
            full_name: fullName,
            phone: raw.phone ?? undefined,
            job_title: raw.job_title ?? undefined,
            role,
            branch_id: branchId,
            permission_template: raw.permission_template ?? 'standard',
            activate_immediately: !options.send_invites,
          },
        });
      }

      let createdCount = 0;
      if (!options.dry_run) {
        for (const item of validRows) {
          try {
            await this.createUser(actor, item.input);
            createdCount += 1;
          } catch (err) {
            errors.push({
              row: item.index,
              email: item.input.email,
              message: err instanceof Error ? err.message : 'Lỗi tạo tài khoản',
            });
          }
        }

        await writeAudit(actor, 'BULK_IMPORT_USERS', 'profiles', actor.id, null, {
          total: rows.length,
          created_count: createdCount,
          error_count: errors.length,
        });
      }

      return {
        total: rows.length,
        valid_count: validRows.length,
        created_count: createdCount,
        dry_run: options.dry_run,
        errors,
      };
    },
  };
}
