import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { AuthActor } from './admin-users.js';

export type TableShape = 'square' | 'rectangle' | 'round' | 'oval' | 'bar' | 'sofa';
export type FloorDecorKind = 'wall' | 'door' | 'counter' | 'plant' | 'window' | 'pillar';

export interface FloorZoneRow {
  id: string;
  branch_id: string;
  name: string;
  sort_order: number;
  canvas_width: number;
  canvas_height: number;
  grid_size: number;
  is_active: boolean;
  version: number;
  updated_at: string;
}

export interface CafeTableRow {
  id: string;
  branch_id: string;
  zone_id: string;
  name: string;
  seats: number;
  shape: TableShape;
  width: number;
  height: number;
  pos_x: number;
  pos_y: number;
  rotation: number;
  color: string | null;
  badge_label: string | null;
  is_locked: boolean;
  sort_order: number;
  version: number;
  updated_at: string;
}

export interface FloorDecorRow {
  id: string;
  branch_id: string;
  zone_id: string;
  kind: FloorDecorKind;
  label: string | null;
  pos_x: number;
  pos_y: number;
  width: number;
  height: number;
  rotation: number;
  color: string | null;
  sort_order: number;
  updated_at: string;
}

export interface BranchFloorplanSnapshot {
  branch_id: string;
  etag: string;
  zones: FloorZoneRow[];
  tables: CafeTableRow[];
  decor: FloorDecorRow[];
}

export interface CreateZoneInput {
  branch_id: string;
  name: string;
  sort_order?: number;
  canvas_width?: number;
  canvas_height?: number;
  grid_size?: number;
}

export interface UpdateZoneInput {
  name?: string;
  sort_order?: number;
  canvas_width?: number;
  canvas_height?: number;
  grid_size?: number;
  is_active?: boolean;
}

export interface CreateTableInput {
  branch_id: string;
  zone_id: string;
  name: string;
  seats?: number;
  shape?: TableShape;
  width?: number;
  height?: number;
  pos_x?: number;
  pos_y?: number;
  rotation?: number;
  color?: string | null;
  badge_label?: string | null;
  is_locked?: boolean;
  sort_order?: number;
}

export interface UpdateTableInput {
  zone_id?: string;
  name?: string;
  seats?: number;
  shape?: TableShape;
  width?: number;
  height?: number;
  pos_x?: number;
  pos_y?: number;
  rotation?: number;
  color?: string | null;
  badge_label?: string | null;
  is_locked?: boolean;
  sort_order?: number;
}

export interface BulkCreateTablesInput {
  branch_id: string;
  zone_id: string;
  prefix: string;
  start_num: number;
  count: number;
  seats: number;
  shape: TableShape;
}

export interface SaveLayoutTableItem {
  id?: string | null;
  name: string;
  seats: number;
  shape: TableShape;
  width: number;
  height: number;
  pos_x: number;
  pos_y: number;
  rotation: number;
  color?: string | null;
  badge_label?: string | null;
  is_locked?: boolean;
  sort_order?: number;
}

export interface SaveLayoutDecorItem {
  id?: string | null;
  kind: FloorDecorKind;
  label?: string | null;
  pos_x: number;
  pos_y: number;
  width: number;
  height: number;
  rotation: number;
  color?: string | null;
  sort_order?: number;
}

export interface SaveZoneLayoutInput {
  branch_id: string;
  zone_id: string;
  expected_version?: number;
  tables: SaveLayoutTableItem[];
  decor: SaveLayoutDecorItem[];
}

export class FloorplanError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'FloorplanError';
  }
}

export interface FloorplanService {
  getBranchFloorplan(branchId: string): Promise<BranchFloorplanSnapshot>;
  createZone(actor: AuthActor, input: CreateZoneInput): Promise<FloorZoneRow>;
  updateZone(actor: AuthActor, zoneId: string, input: UpdateZoneInput): Promise<FloorZoneRow>;
  archiveZone(actor: AuthActor, zoneId: string): Promise<{ id: string; branch_id: string }>;
  createTable(actor: AuthActor, input: CreateTableInput): Promise<CafeTableRow>;
  bulkCreateTables(
    actor: AuthActor,
    input: BulkCreateTablesInput,
  ): Promise<{ created: CafeTableRow[]; skipped: string[] }>;
  updateTable(actor: AuthActor, tableId: string, input: UpdateTableInput): Promise<CafeTableRow>;
  archiveTable(actor: AuthActor, tableId: string): Promise<{ id: string; branch_id: string }>;
  saveZoneLayout(
    actor: AuthActor,
    input: SaveZoneLayoutInput,
  ): Promise<{ zone: FloorZoneRow; tables: CafeTableRow[]; decor: FloorDecorRow[] }>;
}

const CACHE_TTL_MS = 30_000;

export function computeFloorplanEtag(
  branchId: string,
  zones: FloorZoneRow[],
  tables: CafeTableRow[],
  decor: FloorDecorRow[],
): string {
  const sig = [
    branchId,
    ...zones.map((z) => `z:${z.id}:${z.version}:${z.updated_at}`),
    ...tables.map((t) => `t:${t.id}:${t.version}:${t.is_locked ? 1 : 0}:${t.updated_at}`),
    ...decor.map((d) => `d:${d.id}:${d.updated_at}`),
  ].join('|');
  const hash = createHash('sha1').update(sig).digest('hex').slice(0, 16);
  return `"fp-${branchId.slice(0, 8)}-${hash}"`;
}

function mapPgError(error: { code?: string; message?: string } | null, fallback: string): FloorplanError {
  const msg = error?.message ?? fallback;
  if (msg.includes('TABLE_HAS_OPEN_ORDERS')) {
    return new FloorplanError(409, 'TABLE_HAS_OPEN_ORDERS', 'Không thể xóa hoặc lưu trữ bàn đang có đơn chưa thanh toán.');
  }
  if (msg.includes('ZONE_HAS_OPEN_ORDERS')) {
    return new FloorplanError(409, 'ZONE_HAS_OPEN_ORDERS', 'Không thể xóa hoặc lưu trữ khu vực có bàn đang phục vụ.');
  }
  if (msg.includes('VERSION_CONFLICT')) {
    return new FloorplanError(409, 'VERSION_CONFLICT', 'Sơ đồ khu vực vừa được cập nhật từ thiết bị khác. Vui lòng tải lại.');
  }
  if (error?.code === '23505' || msg.includes('duplicate key')) {
    return new FloorplanError(409, 'DUPLICATE_NAME', 'Tên bàn hoặc khu vực đã tồn tại trong chi nhánh.');
  }
  if (msg.includes('ZONE_NOT_FOUND') || msg.includes('ZONE_BRANCH_MISMATCH')) {
    return new FloorplanError(404, 'ZONE_NOT_FOUND', 'Khu vực không tồn tại hoặc không thuộc chi nhánh.');
  }
  return new FloorplanError(500, 'FLOORPLAN_ERROR', fallback);
}

export function createSupabaseFloorplanService(
  supabaseUrl: string,
  serviceRoleKey: string,
): FloorplanService {
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const cache = new Map<string, { data: BranchFloorplanSnapshot; expiresAt: number }>();
  const inFlight = new Map<string, Promise<BranchFloorplanSnapshot>>();

  function invalidateBranch(branchId: string): void {
    cache.delete(branchId);
  }

  async function writeAudit(
    actor: AuthActor,
    action: string,
    entity: string,
    entityId: string,
    newData: Record<string, unknown>,
    oldData?: Record<string, unknown>,
  ): Promise<void> {
    await supabase.from('audit_log').insert({
      actor: actor.id,
      actor_role: actor.role,
      action,
      entity,
      entity_id: entityId,
      ...(oldData ? { old_data: oldData } : {}),
      new_data: newData,
    });
  }

  async function assertActorBranchScope(actor: AuthActor, branchId: string): Promise<void> {
    if (actor.role !== 'admin' && actor.branchId !== branchId) {
      throw new FloorplanError(403, 'FORBIDDEN', 'Bạn chỉ có thể quản lý sơ đồ bàn của chi nhánh mình.');
    }
  }

  async function loadBranchFloorplanUncached(branchId: string): Promise<BranchFloorplanSnapshot> {
    const [zonesRes, tablesRes, decorRes] = await Promise.all([
      supabase
        .from('floor_zones')
        .select('id, branch_id, name, sort_order, canvas_width, canvas_height, grid_size, is_active, version, updated_at')
        .eq('branch_id', branchId)
        .is('archived_at', null)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('cafe_tables')
        .select('id, branch_id, zone_id, name, seats, shape, width, height, pos_x, pos_y, rotation, color, badge_label, is_locked, sort_order, version, updated_at')
        .eq('branch_id', branchId)
        .is('archived_at', null)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('floor_decor_items')
        .select('id, branch_id, zone_id, kind, label, pos_x, pos_y, width, height, rotation, color, sort_order, updated_at')
        .eq('branch_id', branchId)
        .is('archived_at', null)
        .order('sort_order', { ascending: true }),
    ]);

    if (zonesRes.error) throw mapPgError(zonesRes.error, 'Không thể tải danh sách khu vực.');
    if (tablesRes.error) throw mapPgError(tablesRes.error, 'Không thể tải danh sách bàn.');
    if (decorRes.error) throw mapPgError(decorRes.error, 'Không thể tải phần tử trang trí.');

    const zones = (zonesRes.data ?? []) as FloorZoneRow[];
    const tables = (tablesRes.data ?? []) as CafeTableRow[];
    const decor = (decorRes.data ?? []) as FloorDecorRow[];
    const etag = computeFloorplanEtag(branchId, zones, tables, decor);

    return { branch_id: branchId, etag, zones, tables, decor };
  }

  return {
    async getBranchFloorplan(branchId: string): Promise<BranchFloorplanSnapshot> {
      const now = Date.now();
      const cached = cache.get(branchId);
      if (cached && cached.expiresAt > now) {
        return cached.data;
      }

      const existing = inFlight.get(branchId);
      if (existing) {
        return existing;
      }

      const promise = loadBranchFloorplanUncached(branchId)
        .then((snapshot) => {
          cache.set(branchId, { data: snapshot, expiresAt: Date.now() + CACHE_TTL_MS });
          return snapshot;
        })
        .finally(() => {
          inFlight.delete(branchId);
        });

      inFlight.set(branchId, promise);
      return promise;
    },

    async createZone(actor: AuthActor, input: CreateZoneInput): Promise<FloorZoneRow> {
      await assertActorBranchScope(actor, input.branch_id);
      const { data, error } = await supabase
        .from('floor_zones')
        .insert({
          branch_id: input.branch_id,
          name: input.name.trim(),
          sort_order: input.sort_order ?? 0,
          canvas_width: input.canvas_width ?? 1200,
          canvas_height: input.canvas_height ?? 800,
          grid_size: input.grid_size ?? 20,
        })
        .select('id, branch_id, name, sort_order, canvas_width, canvas_height, grid_size, is_active, version, updated_at')
        .single();

      if (error || !data) throw mapPgError(error, 'Không thể tạo khu vực.');
      const row = data as FloorZoneRow;
      invalidateBranch(row.branch_id);
      await writeAudit(actor, 'CREATE_FLOOR_ZONE', 'floor_zones', row.id, {
        branch_id: row.branch_id,
        name: row.name,
      });
      return row;
    },

    async updateZone(actor: AuthActor, zoneId: string, input: UpdateZoneInput): Promise<FloorZoneRow> {
      const { data: existing, error: fetchErr } = await supabase
        .from('floor_zones')
        .select('id, branch_id, name, version')
        .eq('id', zoneId)
        .is('archived_at', null)
        .maybeSingle();

      if (fetchErr || !existing) {
        throw new FloorplanError(404, 'ZONE_NOT_FOUND', 'Không tìm thấy khu vực.');
      }
      await assertActorBranchScope(actor, String(existing.branch_id));

      const patch: Record<string, unknown> = { version: Number(existing.version ?? 1) + 1 };
      if (input.name !== undefined) patch.name = input.name.trim();
      if (input.sort_order !== undefined) patch.sort_order = input.sort_order;
      if (input.canvas_width !== undefined) patch.canvas_width = input.canvas_width;
      if (input.canvas_height !== undefined) patch.canvas_height = input.canvas_height;
      if (input.grid_size !== undefined) patch.grid_size = input.grid_size;
      if (input.is_active !== undefined) patch.is_active = input.is_active;

      const { data, error } = await supabase
        .from('floor_zones')
        .update(patch)
        .eq('id', zoneId)
        .select('id, branch_id, name, sort_order, canvas_width, canvas_height, grid_size, is_active, version, updated_at')
        .single();

      if (error || !data) throw mapPgError(error, 'Không thể cập nhật khu vực.');
      const row = data as FloorZoneRow;
      invalidateBranch(row.branch_id);
      await writeAudit(actor, 'UPDATE_FLOOR_ZONE', 'floor_zones', row.id, patch, {
        name: existing.name,
      });
      return row;
    },

    async archiveZone(actor: AuthActor, zoneId: string): Promise<{ id: string; branch_id: string }> {
      const { data: existing, error: fetchErr } = await supabase
        .from('floor_zones')
        .select('id, branch_id, name')
        .eq('id', zoneId)
        .is('archived_at', null)
        .maybeSingle();

      if (fetchErr || !existing) {
        throw new FloorplanError(404, 'ZONE_NOT_FOUND', 'Không tìm thấy khu vực.');
      }
      const branchId = String(existing.branch_id);
      await assertActorBranchScope(actor, branchId);

      const { error } = await supabase
        .from('floor_zones')
        .update({ archived_at: new Date().toISOString() })
        .eq('id', zoneId);

      if (error) throw mapPgError(error, 'Không thể lưu trữ khu vực.');

      // Also archive empty tables & decor inside this zone
      const nowIso = new Date().toISOString();
      await Promise.all([
        supabase.from('cafe_tables').update({ archived_at: nowIso }).eq('zone_id', zoneId).is('archived_at', null),
        supabase.from('floor_decor_items').update({ archived_at: nowIso }).eq('zone_id', zoneId).is('archived_at', null),
      ]);

      invalidateBranch(branchId);
      await writeAudit(actor, 'ARCHIVE_FLOOR_ZONE', 'floor_zones', zoneId, {
        branch_id: branchId,
        name: existing.name,
      });
      return { id: zoneId, branch_id: branchId };
    },

    async createTable(actor: AuthActor, input: CreateTableInput): Promise<CafeTableRow> {
      await assertActorBranchScope(actor, input.branch_id);
      const { data, error } = await supabase
        .from('cafe_tables')
        .insert({
          branch_id: input.branch_id,
          zone_id: input.zone_id,
          name: input.name.trim(),
          seats: input.seats ?? 4,
          shape: input.shape ?? 'square',
          width: input.width ?? 100,
          height: input.height ?? 90,
          pos_x: input.pos_x ?? 40,
          pos_y: input.pos_y ?? 40,
          rotation: input.rotation ?? 0,
          color: input.color?.trim() || null,
          badge_label: input.badge_label?.trim() || null,
          is_locked: input.is_locked ?? false,
          sort_order: input.sort_order ?? 0,
        })
        .select('id, branch_id, zone_id, name, seats, shape, width, height, pos_x, pos_y, rotation, color, badge_label, is_locked, sort_order, version, updated_at')
        .single();

      if (error || !data) throw mapPgError(error, 'Không thể tạo bàn.');
      const row = data as CafeTableRow;
      invalidateBranch(row.branch_id);
      await writeAudit(actor, 'CREATE_CAFE_TABLE', 'cafe_tables', row.id, {
        branch_id: row.branch_id,
        zone_id: row.zone_id,
        name: row.name,
        seats: row.seats,
        shape: row.shape,
      });
      return row;
    },

    async bulkCreateTables(
      actor: AuthActor,
      input: BulkCreateTablesInput,
    ): Promise<{ created: CafeTableRow[]; skipped: string[] }> {
      await assertActorBranchScope(actor, input.branch_id);

      const { data: zone, error: zoneErr } = await supabase
        .from('floor_zones')
        .select('id, branch_id, canvas_width, canvas_height, version')
        .eq('id', input.zone_id)
        .eq('branch_id', input.branch_id)
        .is('archived_at', null)
        .maybeSingle();

      if (zoneErr || !zone) {
        throw new FloorplanError(404, 'ZONE_NOT_FOUND', 'Khu vực không tồn tại.');
      }

      const { data: existingTables, error: existingErr } = await supabase
        .from('cafe_tables')
        .select('name, zone_id')
        .eq('branch_id', input.branch_id)
        .is('archived_at', null);

      if (existingErr) throw mapPgError(existingErr, 'Không thể kiểm tra tên bàn hiện có.');

      const existingNames = new Set(
        (existingTables ?? []).map((t) => String(t.name ?? '').trim().toLowerCase()),
      );
      const zoneCount = (existingTables ?? []).filter((t) => t.zone_id === input.zone_id).length;

      const w =
        input.shape === 'rectangle' || input.shape === 'oval'
          ? 140
          : input.shape === 'bar'
            ? 180
            : input.shape === 'sofa'
              ? 150
              : 100;
      const h = input.shape === 'bar' ? 60 : 90;
      const canvasW = Number(zone.canvas_width ?? 1200);
      const canvasH = Number(zone.canvas_height ?? 800);

      const toInsert: Array<Record<string, unknown>> = [];
      const skipped: string[] = [];

      for (let i = 0; i < input.count; i += 1) {
        const name = `${input.prefix}${input.start_num + i}`.trim().slice(0, 60);
        if (existingNames.has(name.toLowerCase())) {
          skipped.push(name);
          continue;
        }
        existingNames.add(name.toLowerCase());
        const idx = zoneCount + toInsert.length;
        const col = idx % 5;
        const row = Math.floor(idx / 5);
        toInsert.push({
          branch_id: input.branch_id,
          zone_id: input.zone_id,
          name,
          seats: input.seats,
          shape: input.shape,
          width: w,
          height: h,
          pos_x: Math.min(Math.max(20, canvasW - w - 20), 40 + col * (w + 50)),
          pos_y: Math.min(Math.max(20, canvasH - h - 20), 40 + row * (h + 50)),
          rotation: 0,
          sort_order: idx + 1,
        });
      }

      let created: CafeTableRow[] = [];
      if (toInsert.length > 0) {
        const { data: inserted, error: insertErr } = await supabase
          .from('cafe_tables')
          .insert(toInsert)
          .select('id, branch_id, zone_id, name, seats, shape, width, height, pos_x, pos_y, rotation, color, badge_label, is_locked, sort_order, version, updated_at');

        if (insertErr) throw mapPgError(insertErr, 'Không thể tạo hàng loạt bàn.');
        created = (inserted ?? []) as CafeTableRow[];

        await supabase
          .from('floor_zones')
          .update({ version: Number(zone.version ?? 1) + 1 })
          .eq('id', input.zone_id);
      }

      invalidateBranch(input.branch_id);
      await writeAudit(actor, 'BULK_CREATE_TABLES', 'floor_zones', input.zone_id, {
        branch_id: input.branch_id,
        created_count: created.length,
        skipped_names: skipped,
      });

      return { created, skipped };
    },

    async updateTable(actor: AuthActor, tableId: string, input: UpdateTableInput): Promise<CafeTableRow> {
      const { data: existing, error: fetchErr } = await supabase
        .from('cafe_tables')
        .select('id, branch_id, name, is_locked, version')
        .eq('id', tableId)
        .is('archived_at', null)
        .maybeSingle();

      if (fetchErr || !existing) {
        throw new FloorplanError(404, 'TABLE_NOT_FOUND', 'Không tìm thấy bàn.');
      }
      await assertActorBranchScope(actor, String(existing.branch_id));

      const patch: Record<string, unknown> = { version: Number(existing.version ?? 1) + 1 };
      if (input.zone_id !== undefined) patch.zone_id = input.zone_id;
      if (input.name !== undefined) patch.name = input.name.trim();
      if (input.seats !== undefined) patch.seats = input.seats;
      if (input.shape !== undefined) patch.shape = input.shape;
      if (input.width !== undefined) patch.width = input.width;
      if (input.height !== undefined) patch.height = input.height;
      if (input.pos_x !== undefined) patch.pos_x = input.pos_x;
      if (input.pos_y !== undefined) patch.pos_y = input.pos_y;
      if (input.rotation !== undefined) patch.rotation = input.rotation;
      if (input.color !== undefined) patch.color = input.color?.trim() || null;
      if (input.badge_label !== undefined) patch.badge_label = input.badge_label?.trim() || null;
      if (input.is_locked !== undefined) patch.is_locked = input.is_locked;
      if (input.sort_order !== undefined) patch.sort_order = input.sort_order;

      const { data, error } = await supabase
        .from('cafe_tables')
        .update(patch)
        .eq('id', tableId)
        .select('id, branch_id, zone_id, name, seats, shape, width, height, pos_x, pos_y, rotation, color, badge_label, is_locked, sort_order, version, updated_at')
        .single();

      if (error || !data) throw mapPgError(error, 'Không thể cập nhật bàn.');
      const row = data as CafeTableRow;
      invalidateBranch(row.branch_id);
      await writeAudit(actor, 'UPDATE_CAFE_TABLE', 'cafe_tables', row.id, patch, {
        name: existing.name,
        is_locked: existing.is_locked,
      });
      return row;
    },

    async archiveTable(actor: AuthActor, tableId: string): Promise<{ id: string; branch_id: string }> {
      const { data: existing, error: fetchErr } = await supabase
        .from('cafe_tables')
        .select('id, branch_id, name')
        .eq('id', tableId)
        .is('archived_at', null)
        .maybeSingle();

      if (fetchErr || !existing) {
        throw new FloorplanError(404, 'TABLE_NOT_FOUND', 'Không tìm thấy bàn.');
      }
      const branchId = String(existing.branch_id);
      await assertActorBranchScope(actor, branchId);

      const { error } = await supabase
        .from('cafe_tables')
        .update({ archived_at: new Date().toISOString() })
        .eq('id', tableId);

      if (error) throw mapPgError(error, 'Không thể lưu trữ bàn.');
      invalidateBranch(branchId);
      await writeAudit(actor, 'ARCHIVE_CAFE_TABLE', 'cafe_tables', tableId, {
        branch_id: branchId,
        name: existing.name,
      });
      return { id: tableId, branch_id: branchId };
    },

    async saveZoneLayout(
      actor: AuthActor,
      input: SaveZoneLayoutInput,
    ): Promise<{ zone: FloorZoneRow; tables: CafeTableRow[]; decor: FloorDecorRow[] }> {
      await assertActorBranchScope(actor, input.branch_id);

      const { data: saved, error: saveErr } = await supabase.rpc('api_save_floorplan_layout', {
        p_actor_id: actor.id,
        p_branch_id: input.branch_id,
        p_zone_id: input.zone_id,
        p_expected_zone_version: input.expected_version ?? null,
        p_tables: input.tables,
        p_decor: input.decor,
      });
      if (saveErr || !saved) throw mapPgError(saveErr, 'Không thể lưu sơ đồ khu vực.');
      const result = saved as {
        zone: FloorZoneRow;
        tables: CafeTableRow[];
        decor: FloorDecorRow[];
      };
      invalidateBranch(input.branch_id);
      return result;

      const { data: zone, error: zoneErr } = await supabase
        .from('floor_zones')
        .select('id, branch_id, name, sort_order, canvas_width, canvas_height, grid_size, is_active, version, updated_at')
        .eq('id', input.zone_id)
        .eq('branch_id', input.branch_id)
        .is('archived_at', null)
        .maybeSingle();

      if (zoneErr || !zone) {
        throw new FloorplanError(404, 'ZONE_NOT_FOUND', 'Khu vực không tồn tại.');
      }

      if (
        input.expected_version !== undefined &&
        Number(zone!.version) !== input.expected_version
      ) {
        throw new FloorplanError(
          409,
          'VERSION_CONFLICT',
          `Sơ đồ đã được cập nhật từ thiết bị khác (v${zone!.version}).`,
        );
      }

      // Check duplicate names within submitted tables
      const seenNames = new Set<string>();
      for (const t of input.tables) {
        const key = t.name.trim().toLowerCase();
        if (seenNames.has(key)) {
          throw new FloorplanError(409, 'DUPLICATE_NAME', `Trùng tên bàn "${t.name.trim()}".`);
        }
        seenNames.add(key);
      }

      // Archive tables removed from this zone (trigger blocks if any has unpaid orders)
      const keepTableIds = new Set(input.tables.filter((t) => t.id).map((t) => t.id as string));
      const { data: existingTables } = await supabase
        .from('cafe_tables')
        .select('id, version')
        .eq('zone_id', input.zone_id)
        .eq('branch_id', input.branch_id)
        .is('archived_at', null);

      const existingVersionById = new Map(
        (existingTables ?? []).map((row) => [String(row.id), Number(row.version ?? 1)]),
      );

      for (const row of existingTables ?? []) {
        const id = String(row.id);
        if (!keepTableIds.has(id)) {
          const { error: archErr } = await supabase
            .from('cafe_tables')
            .update({ archived_at: new Date().toISOString() })
            .eq('id', id);
          if (archErr) throw mapPgError(archErr, 'Không thể lưu trữ bàn đã xóa khỏi sơ đồ.');
        }
      }

      // Update existing & insert new tables
      for (let i = 0; i < input.tables.length; i += 1) {
        const item = input.tables[i]!;
        if (item.id && existingVersionById.has(item.id!)) {
          const { error: updErr } = await supabase
            .from('cafe_tables')
            .update({
              name: item.name.trim(),
              seats: item.seats,
              shape: item.shape,
              width: item.width,
              height: item.height,
              pos_x: item.pos_x,
              pos_y: item.pos_y,
              rotation: item.rotation,
              color: item.color?.trim() || null,
              badge_label: item.badge_label?.trim() || null,
              is_locked: item.is_locked ?? false,
              sort_order: item.sort_order ?? i + 1,
              version: (existingVersionById.get(item.id!) ?? 1) + 1,
            })
            .eq('id', item.id!)
            .eq('branch_id', input.branch_id);
          if (updErr) throw mapPgError(updErr, `Không thể cập nhật bàn "${item.name}".`);
        } else {
          const { error: insErr } = await supabase.from('cafe_tables').insert({
            branch_id: input.branch_id,
            zone_id: input.zone_id,
            name: item.name.trim(),
            seats: item.seats,
            shape: item.shape,
            width: item.width,
            height: item.height,
            pos_x: item.pos_x,
            pos_y: item.pos_y,
            rotation: item.rotation,
            color: item.color?.trim() || null,
            badge_label: item.badge_label?.trim() || null,
            is_locked: item.is_locked ?? false,
            sort_order: item.sort_order ?? i + 1,
          });
          if (insErr) throw mapPgError(insErr, `Không thể thêm bàn "${item.name}".`);
        }
      }

      // Decor items: archive removed, update existing, insert new
      const keepDecorIds = new Set(input.decor.filter((d) => d.id).map((d) => d.id as string));
      const { data: existingDecor } = await supabase
        .from('floor_decor_items')
        .select('id')
        .eq('zone_id', input.zone_id)
        .eq('branch_id', input.branch_id)
        .is('archived_at', null);

      const existingDecorSet = new Set((existingDecor ?? []).map((r) => String(r.id)));
      for (const id of existingDecorSet) {
        if (!keepDecorIds.has(id)) {
          await supabase
            .from('floor_decor_items')
            .update({ archived_at: new Date().toISOString() })
            .eq('id', id);
        }
      }

      for (let i = 0; i < input.decor.length; i += 1) {
        const d = input.decor[i]!;
        if (d.id && existingDecorSet.has(d.id!)) {
          await supabase
            .from('floor_decor_items')
            .update({
              kind: d.kind,
              label: d.label?.trim() || null,
              pos_x: d.pos_x,
              pos_y: d.pos_y,
              width: d.width,
              height: d.height,
              rotation: d.rotation,
              color: d.color?.trim() || null,
              sort_order: d.sort_order ?? i,
            })
            .eq('id', d.id!);
        } else {
          await supabase.from('floor_decor_items').insert({
            branch_id: input.branch_id,
            zone_id: input.zone_id,
            kind: d.kind,
            label: d.label?.trim() || null,
            pos_x: d.pos_x,
            pos_y: d.pos_y,
            width: d.width,
            height: d.height,
            rotation: d.rotation,
            color: d.color?.trim() || null,
            sort_order: d.sort_order ?? i,
          });
        }
      }

      // Bump zone version
      const { data: updatedZone, error: bumpErr } = await supabase
        .from('floor_zones')
        .update({ version: Number(zone!.version) + 1 })
        .eq('id', input.zone_id)
        .select('id, branch_id, name, sort_order, canvas_width, canvas_height, grid_size, is_active, version, updated_at')
        .single();

      if (bumpErr || !updatedZone) throw mapPgError(bumpErr, 'Không thể lưu phiên bản sơ đồ.');

      const [savedTablesRes, savedDecorRes] = await Promise.all([
        supabase
          .from('cafe_tables')
          .select('id, branch_id, zone_id, name, seats, shape, width, height, pos_x, pos_y, rotation, color, badge_label, is_locked, sort_order, version, updated_at')
          .eq('zone_id', input.zone_id)
          .is('archived_at', null)
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true }),
        supabase
          .from('floor_decor_items')
          .select('id, branch_id, zone_id, kind, label, pos_x, pos_y, width, height, rotation, color, sort_order, updated_at')
          .eq('zone_id', input.zone_id)
          .is('archived_at', null)
          .order('sort_order', { ascending: true }),
      ]);

      invalidateBranch(input.branch_id);
      const savedTables = (savedTablesRes.data ?? []) as CafeTableRow[];
      const savedDecor = (savedDecorRes.data ?? []) as FloorDecorRow[];

      await writeAudit(actor, 'SAVE_FLOORPLAN_LAYOUT', 'floor_zones', input.zone_id, {
        branch_id: input.branch_id,
        zone_version: (updatedZone as FloorZoneRow).version,
        table_count: savedTables.length,
        decor_count: savedDecor.length,
      });

      return {
        zone: updatedZone as FloorZoneRow,
        tables: savedTables,
        decor: savedDecor,
      };
    },
  };
}
