import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  CafeTable,
  FloorDecor,
  FloorplanClient,
  FloorplanSnapshot,
  FloorZone,
  LayoutDecorInput,
  LayoutTableInput,
} from './types';

type Row = Record<string, unknown>;

export function mapZone(r: Row): FloorZone {
  return {
    id: String(r.id),
    branchId: String(r.branch_id),
    name: String(r.name ?? ''),
    sortOrder: Number(r.sort_order ?? 0),
    canvasWidth: Number(r.canvas_width ?? 1200),
    canvasHeight: Number(r.canvas_height ?? 800),
    gridSize: Number(r.grid_size ?? 20),
    version: Number(r.version ?? 1),
  };
}

export function mapTable(r: Row): CafeTable {
  return {
    id: String(r.id),
    branchId: String(r.branch_id),
    zoneId: String(r.zone_id),
    name: String(r.name ?? ''),
    seats: Number(r.seats ?? 4),
    shape: (r.shape ?? 'square') as CafeTable['shape'],
    width: Number(r.width ?? 100),
    height: Number(r.height ?? 90),
    posX: Number(r.pos_x ?? 0),
    posY: Number(r.pos_y ?? 0),
    rotation: Number(r.rotation ?? 0),
    color: r.color ? String(r.color) : null,
    badgeLabel: r.badge_label ? String(r.badge_label) : null,
    isLocked: Boolean(r.is_locked),
    sortOrder: Number(r.sort_order ?? 0),
    version: Number(r.version ?? 1),
  };
}

export function mapDecor(r: Row): FloorDecor {
  return {
    id: String(r.id),
    branchId: String(r.branch_id),
    zoneId: String(r.zone_id),
    kind: (r.kind ?? 'wall') as FloorDecor['kind'],
    label: r.label ? String(r.label) : null,
    posX: Number(r.pos_x ?? 0),
    posY: Number(r.pos_y ?? 0),
    width: Number(r.width ?? 120),
    height: Number(r.height ?? 20),
    rotation: Number(r.rotation ?? 0),
    color: r.color ? String(r.color) : null,
    sortOrder: Number(r.sort_order ?? 0),
  };
}

export function mapSnapshot(r: Row, etag: string | null): FloorplanSnapshot {
  return {
    branchId: String(r.branch_id),
    etag: etag ?? (r.etag ? String(r.etag) : null),
    zones: ((r.zones as Row[]) ?? []).map(mapZone),
    tables: ((r.tables as Row[]) ?? []).map(mapTable),
    decor: ((r.decor as Row[]) ?? []).map(mapDecor),
  };
}

const r = Math.round;

function tableToApi(t: LayoutTableInput) {
  return {
    ...(t.id ? { id: t.id } : {}),
    name: t.name.trim(),
    seats: r(t.seats),
    shape: t.shape,
    width: r(t.width),
    height: r(t.height),
    pos_x: Math.max(0, r(t.posX)),
    pos_y: Math.max(0, r(t.posY)),
    rotation: r(t.rotation),
    color: t.color,
    badge_label: t.badgeLabel,
    is_locked: t.isLocked,
    sort_order: t.sortOrder,
  };
}

function decorToApi(d: LayoutDecorInput) {
  return {
    ...(d.id ? { id: d.id } : {}),
    kind: d.kind,
    label: d.label,
    pos_x: Math.max(0, r(d.posX)),
    pos_y: Math.max(0, r(d.posY)),
    width: r(d.width),
    height: r(d.height),
    rotation: r(d.rotation),
    color: d.color,
    sort_order: d.sortOrder,
  };
}

export class FloorplanApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'FloorplanApiError';
  }
}

export function createApiFloorplanClient(client: SupabaseClient, apiUrl: string): FloorplanClient {
  const base = apiUrl.replace(/\/$/, '');

  async function request(path: string, init: RequestInit = {}, headers: Record<string, string> = {}) {
    const { data } = await client.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new FloorplanApiError(401, 'UNAUTHORIZED', 'Phiên đăng nhập không hợp lệ.');
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${token}`,
        ...headers,
      },
    });
    if (res.status === 304) return { res, body: null as Row | null };
    const body = (await res.json().catch(() => null)) as Row | null;
    if (!res.ok) {
      const err = (body?.error ?? {}) as Row;
      throw new FloorplanApiError(
        res.status,
        String(err.code ?? 'FLOORPLAN_ERROR'),
        String(err.message ?? 'Không thể xử lý sơ đồ bàn.'),
      );
    }
    return { res, body };
  }

  return {
    async getFloorplan(branchId, etag) {
      const { res, body } = await request(
        `/ops/floorplan?branch_id=${encodeURIComponent(branchId)}`,
        {},
        etag ? { 'If-None-Match': etag } : {},
      );
      if (res.status === 304 || !body) return { notModified: true };
      return { notModified: false, snapshot: mapSnapshot(body, res.headers.get('ETag')) };
    },
    async createZone(branchId, input) {
      const { body } = await request('/ops/floorplan/zones', {
        method: 'POST',
        body: JSON.stringify({
          branch_id: branchId,
          name: input.name.trim(),
          ...(input.canvasWidth ? { canvas_width: input.canvasWidth } : {}),
          ...(input.canvasHeight ? { canvas_height: input.canvasHeight } : {}),
          ...(input.gridSize ? { grid_size: input.gridSize } : {}),
          ...(input.sortOrder !== undefined ? { sort_order: input.sortOrder } : {}),
        }),
      });
      return mapZone((body?.zone ?? {}) as Row);
    },
    async updateZone(zoneId, patch) {
      const { body } = await request(`/ops/floorplan/zones/${zoneId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
          ...(patch.canvasWidth !== undefined ? { canvas_width: patch.canvasWidth } : {}),
          ...(patch.canvasHeight !== undefined ? { canvas_height: patch.canvasHeight } : {}),
          ...(patch.gridSize !== undefined ? { grid_size: patch.gridSize } : {}),
          ...(patch.sortOrder !== undefined ? { sort_order: patch.sortOrder } : {}),
        }),
      });
      return mapZone((body?.zone ?? {}) as Row);
    },
    async archiveZone(zoneId) {
      await request(`/ops/floorplan/zones/${zoneId}`, { method: 'DELETE' });
    },
    async bulkCreateTables(input) {
      const { body } = await request('/ops/floorplan/tables/bulk', {
        method: 'POST',
        body: JSON.stringify({
          branch_id: input.branchId,
          zone_id: input.zoneId,
          prefix: input.prefix,
          start_num: input.startNum,
          count: input.count,
          seats: input.seats,
          shape: input.shape,
        }),
      });
      return {
        created: ((body?.created as Row[]) ?? []).map(mapTable),
        skipped: ((body?.skipped as string[]) ?? []).map(String),
      };
    },
    async saveZoneLayout(input) {
      const { body } = await request(`/ops/floorplan/zones/${input.zoneId}/layout`, {
        method: 'POST',
        body: JSON.stringify({
          branch_id: input.branchId,
          expected_version: input.expectedVersion,
          tables: input.tables.map(tableToApi),
          decor: input.decor.map(decorToApi),
        }),
      });
      return {
        zone: mapZone((body?.zone ?? {}) as Row),
        tables: ((body?.tables as Row[]) ?? []).map(mapTable),
        decor: ((body?.decor as Row[]) ?? []).map(mapDecor),
      };
    },
  };
}
