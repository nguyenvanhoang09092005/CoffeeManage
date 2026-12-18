import { createClient } from '@supabase/supabase-js';

export type AppRole = 'admin' | 'manager' | 'staff';

export interface AuthActor {
  id: string;
  role: AppRole;
  branchId: string | null;
  isActive: boolean;
  aal: string | null;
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

/**
 * Extracts `aal` claim from a JWT payload ONLY AFTER signature/session
 * has been cryptographically verified via Supabase Auth (`auth.getUser`).
 */
export function extractAalFromVerifiedJwt(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) {
    return null;
  }

  try {
    const decoded = Buffer.from(parts[1], 'base64url').toString('utf8');
    const payload = JSON.parse(decoded) as Record<string, unknown>;
    return typeof payload.aal === 'string' ? payload.aal : null;
  } catch {
    return null;
  }
}

interface ProfileRow {
  id: string;
  role: AppRole;
  branch_id: string | null;
  is_active: boolean;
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

  async function writeAudit(entry: AuditRecordInput): Promise<void> {
    const { error } = await supabase.from('audit_log').insert(entry);
    if (error) {
      throw new Error(`Audit log write failed: ${error.message}`);
    }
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
        throw new Error(`Failed to create auth user: ${authError?.message ?? 'unknown'}`);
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
        await supabase.auth.admin.deleteUser(userId);
        throw new Error(`Failed to create profile: ${profileError.message}`);
      }

      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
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

      if (patch.is_active === false) {
        await supabase.auth.admin.updateUserById(userId, { ban_duration: '876000h' });
      } else if (patch.is_active === true) {
        await supabase.auth.admin.updateUserById(userId, { ban_duration: 'none' });
      }

      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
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
