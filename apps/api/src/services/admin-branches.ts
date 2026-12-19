import { createClient } from '@supabase/supabase-js';
import { AdminUserDomainError, type AuthActor } from './admin-users.js';

export interface BranchItem {
  id: string;
  name: string;
  address: string | null;
  wage_region: 1 | 2 | 3 | 4;
  lat: number | null;
  lng: number | null;
  geofence_m: number;
  opening_hours: string | null;
  is_active: boolean;
  created_at: string;
}

export interface CreateBranchInput {
  name: string;
  address?: string | null;
  wage_region: 1 | 2 | 3 | 4;
  lat?: number | null;
  lng?: number | null;
  geofence_m: number;
  opening_hours?: string | null;
  is_active?: boolean;
}

export interface UpdateBranchInput {
  name?: string;
  address?: string | null;
  wage_region?: 1 | 2 | 3 | 4;
  lat?: number | null;
  lng?: number | null;
  geofence_m?: number;
  opening_hours?: string | null;
  is_active?: boolean;
}

export interface AdminBranchService {
  listBranches(actor: AuthActor): Promise<BranchItem[]>;
  createBranch(actor: AuthActor, input: CreateBranchInput): Promise<BranchItem>;
  updateBranch(
    actor: AuthActor,
    branchId: string,
    patch: UpdateBranchInput,
  ): Promise<BranchItem | null>;
  deleteBranch(actor: AuthActor, branchId: string): Promise<void>;
}

export function createSupabaseAdminBranchService(
  supabaseUrl: string,
  serviceRoleKey: string,
): AdminBranchService {
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  async function writeAudit(
    actor: AuthActor,
    action: string,
    branchId: string,
    oldData: Record<string, unknown> | null,
    newData: Record<string, unknown> | null,
  ): Promise<void> {
    const { error } = await supabase.from('audit_log').insert({
      actor: actor.id,
      actor_role: actor.role,
      source: 'service',
      action,
      entity: 'branches',
      entity_id: branchId,
      old_data: oldData,
      new_data: newData,
    });
    if (error) {
      throw new Error(`Audit log write failed: ${error.message}`);
    }
  }

  return {
    async listBranches(actor: AuthActor): Promise<BranchItem[]> {
      let query = supabase
        .from('branches')
        .select('id, name, address, wage_region, lat, lng, geofence_m, opening_hours, is_active, created_at')
        .order('name', { ascending: true });

      if (actor.role === 'manager') {
        if (!actor.branchId) return [];
        query = query.eq('id', actor.branchId);
      }

      const { data, error } = await query;
      if (error) {
        throw new Error(`Failed to list branches: ${error.message}`);
      }
      return (data ?? []) as BranchItem[];
    },

    async createBranch(actor: AuthActor, input: CreateBranchInput): Promise<BranchItem> {
      const { data, error } = await supabase
        .from('branches')
        .insert({
          name: input.name,
          address: input.address ?? null,
          wage_region: input.wage_region,
          lat: input.lat ?? null,
          lng: input.lng ?? null,
          geofence_m: input.geofence_m,
          opening_hours: input.opening_hours ?? null,
          is_active: input.is_active ?? true,
        })
        .select('id, name, address, wage_region, lat, lng, geofence_m, opening_hours, is_active, created_at')
        .single<BranchItem>();

      if (error || !data) {
        throw new Error(`Failed to create branch: ${error?.message ?? 'unknown'}`);
      }

      await writeAudit(actor, 'ADMIN_CREATE_BRANCH', data.id, null, {
        name: data.name,
        wage_region: data.wage_region,
        geofence_m: data.geofence_m,
        is_active: data.is_active,
      });

      return data;
    },

    async updateBranch(
      actor: AuthActor,
      branchId: string,
      patch: UpdateBranchInput,
    ): Promise<BranchItem | null> {
      const { data: existing, error: fetchErr } = await supabase
        .from('branches')
        .select('id, name, address, wage_region, lat, lng, geofence_m, opening_hours, is_active, created_at')
        .eq('id', branchId)
        .maybeSingle<BranchItem>();

      if (fetchErr) {
        throw new Error(`Failed to fetch branch: ${fetchErr.message}`);
      }
      if (!existing) return null;

      const updateFields: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (patch.name !== undefined) updateFields.name = patch.name;
      if (patch.address !== undefined) updateFields.address = patch.address;
      if (patch.wage_region !== undefined) updateFields.wage_region = patch.wage_region;
      if (patch.lat !== undefined) updateFields.lat = patch.lat;
      if (patch.lng !== undefined) updateFields.lng = patch.lng;
      if (patch.geofence_m !== undefined) updateFields.geofence_m = patch.geofence_m;
      if (patch.opening_hours !== undefined) updateFields.opening_hours = patch.opening_hours;
      if (patch.is_active !== undefined) updateFields.is_active = patch.is_active;

      const { data: updated, error: updateErr } = await supabase
        .from('branches')
        .update(updateFields)
        .eq('id', branchId)
        .select('id, name, address, wage_region, lat, lng, geofence_m, opening_hours, is_active, created_at')
        .single<BranchItem>();

      if (updateErr || !updated) {
        throw new Error(`Failed to update branch: ${updateErr?.message ?? 'unknown'}`);
      }

      await writeAudit(
        actor,
        'ADMIN_UPDATE_BRANCH',
        branchId,
        {
          name: existing.name,
          wage_region: existing.wage_region,
          geofence_m: existing.geofence_m,
          is_active: existing.is_active,
        },
        {
          name: updated.name,
          wage_region: updated.wage_region,
          geofence_m: updated.geofence_m,
          is_active: updated.is_active,
        },
      );

      return updated;
    },

    async deleteBranch(actor: AuthActor, branchId: string): Promise<void> {
      const { data: existing, error: fetchErr } = await supabase
        .from('branches')
        .select('id, name')
        .eq('id', branchId)
        .maybeSingle<{ id: string; name: string }>();

      if (fetchErr) {
        throw new Error(`Failed to load branch: ${fetchErr.message}`);
      }
      if (!existing) {
        throw new AdminUserDomainError(404, 'NOT_FOUND', 'Branch not found');
      }

      const [profiles, orders, contracts, shifts, inventory, payroll] = await Promise.all([
        supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('branch_id', branchId),
        supabase.from('orders').select('id', { count: 'exact', head: true }).eq('branch_id', branchId),
        supabase.from('employment_contracts').select('id', { count: 'exact', head: true }).eq('branch_id', branchId),
        supabase.from('shifts').select('id', { count: 'exact', head: true }).eq('branch_id', branchId),
        supabase.from('inventory_items').select('id', { count: 'exact', head: true }).eq('branch_id', branchId),
        supabase.from('payroll_periods').select('id', { count: 'exact', head: true }).eq('branch_id', branchId),
      ]);

      const depCount =
        (profiles.count ?? 0) +
        (orders.count ?? 0) +
        (contracts.count ?? 0) +
        (shifts.count ?? 0) +
        (inventory.count ?? 0) +
        (payroll.count ?? 0);

      if (depCount > 0) {
        throw new AdminUserDomainError(
          409,
          'BRANCH_HAS_DEPENDENCIES',
          'Không thể xóa chi nhánh đang có nhân viên, đơn hàng hoặc dữ liệu vận hành. Vui lòng chuyển sang Ngừng hoạt động.',
        );
      }

      const { error: deleteErr } = await supabase.from('branches').delete().eq('id', branchId);
      if (deleteErr) {
        if (deleteErr.message.includes('Cannot delete branch')) {
          throw new AdminUserDomainError(
            409,
            'BRANCH_HAS_DEPENDENCIES',
            'Không thể xóa chi nhánh đang có dữ liệu liên quan. Vui lòng chuyển sang Ngừng hoạt động.',
          );
        }
        throw new Error(`Failed to delete branch: ${deleteErr.message}`);
      }

      await writeAudit(actor, 'ADMIN_DELETE_BRANCH', branchId, { name: existing.name }, null);
    },
  };
}
