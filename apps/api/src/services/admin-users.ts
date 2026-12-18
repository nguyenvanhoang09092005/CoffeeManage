import { createClient } from '@supabase/supabase-js';

export type AppRole = 'admin' | 'manager' | 'staff';

export interface AuthActor {
  id: string;
  role: AppRole;
  branchId: string | null;
  isActive: boolean;
  aal: string | null;
  passwordAuthAt: number | null;
}

export interface AuthVerifier {
  verifyBearerToken(token: string): Promise<AuthActor | null>;
}

export interface CreateUserInput {
  email: string;
  password: string;
  full_name: string;
  phone?: string;
  role: AppRole;
  branch_id: string;
}

export interface CreatedUser {
  id: string;
  email: string;
  full_name: string;
  role: AppRole;
  branch_id: string;
  is_active: boolean;
}

export interface UpdateUserAccessInput {
  role?: AppRole;
  branch_id?: string;
  is_active?: boolean;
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

export interface AdminUserService {
  createUser(actor: AuthActor, input: CreateUserInput): Promise<CreatedUser>;
  updateUserAccess(
    actor: AuthActor,
    userId: string,
    patch: UpdateUserAccessInput,
  ): Promise<UpdatedUserAccess | null>;
}

export class UpstreamAuthError extends Error {
  readonly statusCode = 502;
  readonly code = 'AUTH_PROVIDER_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'UpstreamAuthError';
  }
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
}

interface SupabaseErrorLike {
  message: string;
}

export interface SupabaseAdminLikeClient {
  auth: {
    getUser(token: string): Promise<{
      data: { user: { id: string } | null };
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
        attributes: { ban_duration: string },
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
    const { error } = await supabase.from('audit_log').insert(entry);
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
    async verifyBearerToken(token: string): Promise<AuthActor | null> {
      const { data: userData, error: authError } = await supabase.auth.getUser(token);
      if (authError || !userData.user) {
        return null;
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('id, role, branch_id, is_active')
        .eq('id', userData.user.id)
        .single<ProfileRow>();

      if (profileError || !profile) {
        return null;
      }

      return {
        id: profile.id,
        role: profile.role,
        branchId: profile.branch_id,
        isActive: profile.is_active,
        aal: extractAalFromVerifiedJwt(token),
        passwordAuthAt: extractPasswordAuthAtFromVerifiedJwt(token),
      };
    },
  };

  const adminUserService: AdminUserService = {
    async createUser(actor: AuthActor, input: CreateUserInput): Promise<CreatedUser> {
      const { data: createdAuth, error: authError } = await supabase.auth.admin.createUser({
        email: input.email,
        password: input.password,
        email_confirm: true,
      });

      if (authError || !createdAuth.user) {
        throw new UpstreamAuthError(
          `Failed to create auth user: ${authError?.message ?? 'unknown'}`,
        );
      }

      const userId = createdAuth.user.id;
      const { error: profileError } = await supabase.from('profiles').insert({
        id: userId,
        branch_id: input.branch_id,
        role: input.role,
        full_name: input.full_name,
        phone: input.phone ?? null,
        is_active: true,
      });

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

      const updateFields: Partial<ProfileRow> = {};
      if (patch.role !== undefined) updateFields.role = patch.role;
      if (patch.branch_id !== undefined) updateFields.branch_id = patch.branch_id;
      if (patch.is_active !== undefined) updateFields.is_active = patch.is_active;

      const { data: updated, error: updateError } = await supabase
        .from('profiles')
        .update(updateFields)
        .eq('id', userId)
        .select('id, role, branch_id, is_active')
        .single<ProfileRow>();

      if (updateError || !updated) {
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
): { authVerifier: AuthVerifier; adminUserService: AdminUserService } {
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  return createAdminServicesFromClient(supabase as unknown as SupabaseAdminLikeClient);
}
