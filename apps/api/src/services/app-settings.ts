import { createClient } from '@supabase/supabase-js';
import type { AuthActor } from './admin-users.js';
import { decryptCccd, encryptCccd } from './cccd-crypto.js';

export interface AppSettingsSnapshot {
  manager_create_requires_approval: boolean;
  manager_daily_create_limit: number;
  manager_monthly_create_limit: number;
  manager_invite_daily_limit: number;
  initial_password_expiry_days: number;
  print_guide_include_password: boolean;
  has_default_password: boolean;
}

export interface UpdateAppSettingsInput {
  manager_create_requires_approval?: boolean;
  manager_daily_create_limit?: number;
  manager_monthly_create_limit?: number;
  manager_invite_daily_limit?: number;
  initial_password_expiry_days?: number;
  print_guide_include_password?: boolean;
  default_new_user_password?: string;
}

export interface AuditLogQuery {
  actor?: string;
  entity?: string;
  action?: string;
  from?: string;
  to?: string;
  limit?: number;
}

export interface AuditLogRow {
  id: number;
  at: string;
  actor: string | null;
  actor_role: string | null;
  source: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}

export interface BranchKdsSettingResult {
  branch_id: string;
  kds_enabled: boolean;
  transitioned_order_count?: number;
}

export interface AppSettingsService {
  getSettings(): Promise<AppSettingsSnapshot>;
  getEffectiveDefaultPassword(): Promise<string | null>;
  updateSettings(actor: AuthActor, input: UpdateAppSettingsInput): Promise<AppSettingsSnapshot>;
  revealDefaultPassword(actor: AuthActor): Promise<string | null>;
  isPasswordSameAsDefault(candidate: string): Promise<boolean>;
  listAuditLogs(query: AuditLogQuery): Promise<AuditLogRow[]>;
  writeAuditExportLog(actor: AuthActor, filters: AuditLogQuery, rowCount: number): Promise<void>;
  getBranchKdsSetting?(branchId: string): Promise<BranchKdsSettingResult>;
  setBranchKdsSetting?(
    actor: AuthActor,
    branchId: string,
    enabled: boolean,
    completeActiveKds?: boolean,
  ): Promise<BranchKdsSettingResult>;
}

const DEFAULTS: Omit<AppSettingsSnapshot, 'has_default_password'> = {
  manager_create_requires_approval: true,
  manager_daily_create_limit: 10,
  manager_monthly_create_limit: 30,
  manager_invite_daily_limit: 5,
  initial_password_expiry_days: 7,
  print_guide_include_password: false,
};

function parseBool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

function parseIntSetting(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : fallback;
}

export function createSupabaseAppSettingsService(
  supabaseUrl: string,
  serviceRoleKey: string,
  envDefaultPassword?: string,
): AppSettingsService {
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const secretKey = process.env.CCCD_ENCRYPTION_KEY || serviceRoleKey;
  const kdsCache = new Map<string, { value: BranchKdsSettingResult; expiresAt: number }>();
  const KDS_CACHE_TTL_MS = 30_000;

  async function loadMap(): Promise<Map<string, unknown>> {
    const { data, error } = await supabase.from('app_settings').select('key, value');
    if (error) {
      throw new Error(`Failed to read app_settings: ${error.message}`);
    }
    const map = new Map<string, unknown>();
    for (const row of (data ?? []) as Array<{ key: string; value: unknown }>) {
      map.set(row.key, row.value);
    }
    return map;
  }

  async function resolveDefaultPasswordFromMap(map: Map<string, unknown>): Promise<string | null> {
    const encObj = map.get('default_new_user_password_enc') as { cipher?: string } | undefined;
    if (encObj && typeof encObj.cipher === 'string') {
      const decrypted = decryptCccd(encObj.cipher, secretKey);
      if (decrypted) return decrypted;
    }
    return envDefaultPassword ?? null;
  }

  return {
    async getSettings(): Promise<AppSettingsSnapshot> {
      const map = await loadMap();
      const effectivePw = await resolveDefaultPasswordFromMap(map);
      return {
        manager_create_requires_approval: parseBool(
          map.get('manager_create_requires_approval'),
          DEFAULTS.manager_create_requires_approval,
        ),
        manager_daily_create_limit: parseIntSetting(
          map.get('manager_daily_create_limit'),
          DEFAULTS.manager_daily_create_limit,
        ),
        manager_monthly_create_limit: parseIntSetting(
          map.get('manager_monthly_create_limit'),
          DEFAULTS.manager_monthly_create_limit,
        ),
        manager_invite_daily_limit: parseIntSetting(
          map.get('manager_invite_daily_limit'),
          DEFAULTS.manager_invite_daily_limit,
        ),
        initial_password_expiry_days: parseIntSetting(
          map.get('initial_password_expiry_days'),
          DEFAULTS.initial_password_expiry_days,
        ),
        print_guide_include_password: parseBool(
          map.get('print_guide_include_password'),
          DEFAULTS.print_guide_include_password,
        ),
        has_default_password: Boolean(effectivePw),
      };
    },

    async getEffectiveDefaultPassword(): Promise<string | null> {
      const map = await loadMap();
      return resolveDefaultPasswordFromMap(map);
    },

    async updateSettings(
      actor: AuthActor,
      input: UpdateAppSettingsInput,
    ): Promise<AppSettingsSnapshot> {
      const upserts: Array<{ key: string; value: unknown; updated_by: string; updated_at: string }> = [];
      const nowIso = new Date().toISOString();

      const scalarKeys = [
        'manager_create_requires_approval',
        'manager_daily_create_limit',
        'manager_monthly_create_limit',
        'manager_invite_daily_limit',
        'initial_password_expiry_days',
        'print_guide_include_password',
      ] as const;

      for (const k of scalarKeys) {
        if (input[k] !== undefined) {
          upserts.push({ key: k, value: input[k], updated_by: actor.id, updated_at: nowIso });
        }
      }

      if (input.default_new_user_password !== undefined) {
        const { encrypted } = encryptCccd(input.default_new_user_password, secretKey);
        upserts.push({
          key: 'default_new_user_password_enc',
          value: { cipher: encrypted },
          updated_by: actor.id,
          updated_at: nowIso,
        });
      }

      if (upserts.length > 0) {
        const { error } = await supabase
          .from('app_settings')
          .upsert(upserts, { onConflict: 'key' });
        if (error) {
          throw new Error(`Failed to update app_settings: ${error.message}`);
        }
      }

      await supabase.from('audit_log').insert({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'ADMIN_UPDATE_SETTINGS',
        entity: 'app_settings',
        entity_id: 'system',
        old_data: null,
        new_data: {
          updated_keys: upserts.map((u) => u.key),
          default_password_changed: input.default_new_user_password !== undefined,
        },
      });

      return this.getSettings();
    },

    async revealDefaultPassword(actor: AuthActor): Promise<string | null> {
      const pw = await this.getEffectiveDefaultPassword();
      await supabase.from('audit_log').insert({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'ADMIN_REVEAL_DEFAULT_PASSWORD',
        entity: 'app_settings',
        entity_id: 'default_new_user_password_enc',
        old_data: null,
        new_data: { revealed: Boolean(pw) },
      });
      return pw;
    },

    async isPasswordSameAsDefault(candidate: string): Promise<boolean> {
      const pw = await this.getEffectiveDefaultPassword();
      if (!pw) return false;
      return candidate === pw;
    },

    async listAuditLogs(query: AuditLogQuery): Promise<AuditLogRow[]> {
      let q = supabase
        .from('audit_log')
        .select('id, at, actor, actor_role, source, action, entity, entity_id, old_data, new_data')
        .order('at', { ascending: false })
        .limit(Math.min(500, Math.max(1, query.limit ?? 100)));

      if (query.actor) q = q.eq('actor', query.actor);
      if (query.entity) q = q.eq('entity', query.entity);
      if (query.action) q = q.eq('action', query.action);
      if (query.from) q = q.gte('at', query.from);
      if (query.to) q = q.lte('at', query.to);

      const { data, error } = await q;
      if (error) {
        throw new Error(`Failed to query audit_log: ${error.message}`);
      }
      return (data ?? []) as AuditLogRow[];
    },

    async writeAuditExportLog(
      actor: AuthActor,
      filters: AuditLogQuery,
      rowCount: number,
    ): Promise<void> {
      await supabase.from('audit_log').insert({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'ADMIN_EXPORT_AUDIT_LOG',
        entity: 'audit_log',
        entity_id: 'export',
        old_data: null,
        new_data: { filters, row_count: rowCount },
      });
    },

    async getBranchKdsSetting(branchId: string): Promise<BranchKdsSettingResult> {
      const cached = kdsCache.get(branchId);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.value;
      }
      const { data, error } = await supabase
        .from('branches')
        .select('id, kds_enabled')
        .eq('id', branchId)
        .maybeSingle();
      if (error) {
        throw new Error(`Failed to read branch KDS setting: ${error.message}`);
      }
      if (!data) {
        throw new Error('Branch not found');
      }
      const result: BranchKdsSettingResult = {
        branch_id: String(data.id),
        kds_enabled: data.kds_enabled !== false,
      };
      kdsCache.set(branchId, { value: result, expiresAt: Date.now() + KDS_CACHE_TTL_MS });
      return result;
    },

    async setBranchKdsSetting(
      actor: AuthActor,
      branchId: string,
      enabled: boolean,
      completeActiveKds = true,
    ): Promise<BranchKdsSettingResult> {
      const { data: currentBranch, error: readErr } = await supabase
        .from('branches')
        .select('id, kds_enabled')
        .eq('id', branchId)
        .maybeSingle();
      if (readErr || !currentBranch) {
        throw new Error(readErr?.message ?? 'Branch not found');
      }

      const oldEnabled = currentBranch.kds_enabled !== false;
      const { error: updateErr } = await supabase
        .from('branches')
        .update({ kds_enabled: enabled })
        .eq('id', branchId);
      if (updateErr) {
        throw new Error(`Failed to update branch KDS setting: ${updateErr.message}`);
      }

      let transitionedOrderCount = 0;
      if (!enabled && completeActiveKds) {
        const { data: activeOrders } = await supabase
          .from('orders')
          .select('id')
          .eq('branch_id', branchId)
          .in('status', ['sent', 'preparing', 'ready']);
        const activeIds = (activeOrders ?? []).map((row) => String((row as { id: string }).id));
        if (activeIds.length > 0) {
          const nowIso = new Date().toISOString();
          await supabase
            .from('orders')
            .update({ status: 'served', updated_at: nowIso })
            .in('id', activeIds);
          await supabase
            .from('order_items')
            .update({ status: 'served', updated_at: nowIso })
            .in('order_id', activeIds)
            .in('status', ['new', 'preparing', 'ready']);
          transitionedOrderCount = activeIds.length;
        }
      }

      await supabase.from('audit_log').insert({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'SET_BRANCH_KDS_ENABLED',
        entity: 'branches',
        entity_id: branchId,
        old_data: { kds_enabled: oldEnabled },
        new_data: { kds_enabled: enabled, transitioned_order_count: transitionedOrderCount },
      });

      const result: BranchKdsSettingResult = {
        branch_id: branchId,
        kds_enabled: enabled,
        transitioned_order_count: transitionedOrderCount,
      };
      kdsCache.set(branchId, {
        value: { branch_id: branchId, kds_enabled: enabled },
        expiresAt: Date.now() + KDS_CACHE_TTL_MS,
      });
      return result;
    },
  };
}
