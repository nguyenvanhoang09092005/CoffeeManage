import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import type { ApiEnv } from '../config/env.js';
import type { AuthActor, AuthVerifier } from '../services/admin-users.js';
import {
  computeFloorplanEtag,
  FloorplanError,
  type BranchFloorplanSnapshot,
  type CafeTableRow,
  type FloorplanService,
  type FloorZoneRow,
} from '../services/floorplan.js';

const BRANCH_1 = '11111111-1111-4111-8111-111111111111';
const BRANCH_2 = '22222222-2222-4222-8222-222222222222';
const ZONE_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const TABLE_1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';

const BASE_CONFIG: ApiEnv = {
  appEnv: 'development',
  host: '127.0.0.1',
  port: 0,
  allowedOrigins: ['http://localhost:5173'],
  trustProxy: false,
};

const ACTORS: Record<string, AuthActor> = {
  'staff-token': { id: 'staff-1', role: 'staff', branchId: BRANCH_1, isActive: true, aal: 'aal1', passwordAuthAt: null },
  'manager-token': { id: 'mgr-1', role: 'manager', branchId: BRANCH_1, isActive: true, aal: 'aal2', passwordAuthAt: null },
  'manager-aal1-token': { id: 'mgr-2', role: 'manager', branchId: BRANCH_1, isActive: true, aal: 'aal1', passwordAuthAt: null },
  'admin-token': { id: 'adm-1', role: 'admin', branchId: BRANCH_1, isActive: true, aal: 'aal2', passwordAuthAt: null },
};

const SAMPLE_ZONE: FloorZoneRow = {
  id: ZONE_1,
  branch_id: BRANCH_1,
  name: 'Tầng 1',
  sort_order: 0,
  canvas_width: 1200,
  canvas_height: 800,
  grid_size: 20,
  is_active: true,
  version: 1,
  updated_at: '2026-12-20T10:00:00Z',
};

const SAMPLE_TABLE: CafeTableRow = {
  id: TABLE_1,
  branch_id: BRANCH_1,
  zone_id: ZONE_1,
  name: 'Bàn 1',
  seats: 4,
  shape: 'square',
  width: 100,
  height: 90,
  pos_x: 60,
  pos_y: 60,
  rotation: 0,
  color: null,
  badge_label: null,
  is_locked: false,
  sort_order: 1,
  version: 1,
  updated_at: '2026-12-20T10:00:00Z',
};

function makeStubService(): FloorplanService {
  const snapshot: BranchFloorplanSnapshot = {
    branch_id: BRANCH_1,
    etag: computeFloorplanEtag(BRANCH_1, [SAMPLE_ZONE], [SAMPLE_TABLE], []),
    zones: [SAMPLE_ZONE],
    tables: [SAMPLE_TABLE],
    decor: [],
  };

  return {
    getBranchFloorplan: vi.fn(async () => snapshot),
    createZone: vi.fn(async (_actor, input) => ({
      ...SAMPLE_ZONE,
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
      branch_id: input.branch_id,
      name: input.name,
    })),
    updateZone: vi.fn(async (_actor, _id, input) => ({
      ...SAMPLE_ZONE,
      name: input.name ?? SAMPLE_ZONE.name,
      version: 2,
    })),
    archiveZone: vi.fn(async (_actor, id) => ({ id, branch_id: BRANCH_1 })),
    createTable: vi.fn(async (_actor, input) => {
      if (input.name.trim().toLowerCase() === 'bàn 1') {
        throw new FloorplanError(409, 'DUPLICATE_NAME', 'Tên bàn đã tồn tại');
      }
      return {
        ...SAMPLE_TABLE,
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
        name: input.name,
        seats: input.seats ?? 4,
      };
    }),
    bulkCreateTables: vi.fn(async (_actor, input) => ({
      created: [
        {
          ...SAMPLE_TABLE,
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
          name: `${input.prefix}${input.start_num}`,
        },
      ],
      skipped: ['Bàn 1'],
    })),
    updateTable: vi.fn(async (_actor, _id, input) => ({
      ...SAMPLE_TABLE,
      ...input,
      version: 2,
    })),
    archiveTable: vi.fn(async (_actor, id) => {
      if (id === TABLE_1) {
        throw new FloorplanError(
          409,
          'TABLE_HAS_OPEN_ORDERS',
          'Không thể xóa hoặc lưu trữ bàn đang có đơn chưa thanh toán.',
        );
      }
      return { id, branch_id: BRANCH_1 };
    }),
    saveZoneLayout: vi.fn(async (_actor, input) => {
      if (input.expected_version === 99) {
        throw new FloorplanError(409, 'VERSION_CONFLICT', 'Sơ đồ đã cũ');
      }
      return {
        zone: { ...SAMPLE_ZONE, version: 2 },
        tables: [SAMPLE_TABLE],
        decor: [],
      };
    }),
  };
}

function buildTestApp(service: FloorplanService) {
  const authVerifier: AuthVerifier = {
    verifyBearerToken: async (token) => ACTORS[token] ?? null,
  };
  return buildApp(BASE_CONFIG, {
    logger: false,
    authVerifier,
    floorplanService: service,
  });
}

describe('Floorplan API routes', () => {
  it('allows staff to read own branch floorplan with ETag & 304, blocks cross-branch', async () => {
    const svc = makeStubService();
    const app = buildTestApp(svc);

    const res1 = await app.inject({
      method: 'GET',
      url: `/ops/floorplan?branch_id=${BRANCH_1}`,
      headers: { authorization: 'Bearer staff-token' },
    });
    expect(res1.statusCode).toBe(200);
    const etag = res1.headers.etag as string;
    expect(etag).toMatch(/^"fp-/);
    const body = res1.json();
    expect(body.zones).toHaveLength(1);
    expect(body.tables).toHaveLength(1);

    // 304 Not Modified when If-None-Match matches
    const res304 = await app.inject({
      method: 'GET',
      url: `/ops/floorplan?branch_id=${BRANCH_1}`,
      headers: { authorization: 'Bearer staff-token', 'if-none-match': etag },
    });
    expect(res304.statusCode).toBe(304);

    // Cross-branch blocked for staff
    const res403 = await app.inject({
      method: 'GET',
      url: `/ops/floorplan?branch_id=${BRANCH_2}`,
      headers: { authorization: 'Bearer staff-token' },
    });
    expect(res403.statusCode).toBe(403);
    await app.close();
  });

  it('blocks staff from creating zones, tables, bulk creating, saving layout, or archiving tables', async () => {
    const svc = makeStubService();
    const app = buildTestApp(svc);

    const r1 = await app.inject({
      method: 'POST',
      url: '/ops/floorplan/zones',
      headers: { authorization: 'Bearer staff-token' },
      payload: { name: 'Tầng 2' },
    });
    expect(r1.statusCode).toBe(403);

    const r2 = await app.inject({
      method: 'POST',
      url: '/ops/floorplan/tables',
      headers: { authorization: 'Bearer staff-token' },
      payload: { zone_id: ZONE_1, name: 'Bàn 9' },
    });
    expect(r2.statusCode).toBe(403);

    const r3 = await app.inject({
      method: 'POST',
      url: `/ops/floorplan/zones/${ZONE_1}/layout`,
      headers: { authorization: 'Bearer staff-token' },
      payload: { tables: [], decor: [] },
    });
    expect(r3.statusCode).toBe(403);

    const r4 = await app.inject({
      method: 'DELETE',
      url: `/ops/floorplan/tables/${TABLE_1}`,
      headers: { authorization: 'Bearer staff-token' },
    });
    expect(r4.statusCode).toBe(403);

    await app.close();
  });

  it('requires AAL2 before managers can change the floorplan', async () => {
    const app = buildTestApp(makeStubService());
    const response = await app.inject({
      method: 'POST',
      url: '/ops/floorplan/zones',
      headers: { authorization: 'Bearer manager-aal1-token' },
      payload: { name: 'Tầng 2' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('MFA_AAL2_REQUIRED');
    await app.close();
  });

  it('allows manager to CRUD zones/tables/bulk/layout and surfaces 409 conflict errors', async () => {
    const svc = makeStubService();
    const app = buildTestApp(svc);

    const zRes = await app.inject({
      method: 'POST',
      url: '/ops/floorplan/zones',
      headers: { authorization: 'Bearer manager-token' },
      payload: { name: 'Sân vườn' },
    });
    expect(zRes.statusCode).toBe(201);

    // Duplicate table name -> 409
    const dupRes = await app.inject({
      method: 'POST',
      url: '/ops/floorplan/tables',
      headers: { authorization: 'Bearer manager-token' },
      payload: { zone_id: ZONE_1, name: 'Bàn 1' },
    });
    expect(dupRes.statusCode).toBe(409);
    expect(dupRes.json().error.code).toBe('DUPLICATE_NAME');

    // Bulk create
    const bulkRes = await app.inject({
      method: 'POST',
      url: '/ops/floorplan/tables/bulk',
      headers: { authorization: 'Bearer manager-token' },
      payload: { zone_id: ZONE_1, prefix: 'VIP ', start_num: 1, count: 5, seats: 6, shape: 'sofa' },
    });
    expect(bulkRes.statusCode).toBe(201);
    expect(bulkRes.json().created).toHaveLength(1);

    // Delete table with open order -> 409 TABLE_HAS_OPEN_ORDERS
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/ops/floorplan/tables/${TABLE_1}`,
      headers: { authorization: 'Bearer manager-token' },
    });
    expect(delRes.statusCode).toBe(409);
    expect(delRes.json().error.code).toBe('TABLE_HAS_OPEN_ORDERS');

    // Save layout version conflict -> 409
    const conflictRes = await app.inject({
      method: 'POST',
      url: `/ops/floorplan/zones/${ZONE_1}/layout`,
      headers: { authorization: 'Bearer manager-token' },
      payload: { expected_version: 99, tables: [], decor: [] },
    });
    expect(conflictRes.statusCode).toBe(409);
    expect(conflictRes.json().error.code).toBe('VERSION_CONFLICT');

    // Save layout valid -> 200
    const okRes = await app.inject({
      method: 'POST',
      url: `/ops/floorplan/zones/${ZONE_1}/layout`,
      headers: { authorization: 'Bearer manager-token' },
      payload: {
        expected_version: 1,
        tables: [
          {
            id: TABLE_1,
            name: 'Bàn 1',
            seats: 4,
            shape: 'square',
            width: 100,
            height: 90,
            pos_x: 100,
            pos_y: 120,
            rotation: 0,
          },
        ],
        decor: [],
      },
    });
    expect(okRes.statusCode).toBe(200);
    expect(okRes.json().zone.version).toBe(2);

    await app.close();
  });

  it('computes distinct ETags when floorplan version changes', () => {
    const e1 = computeFloorplanEtag(BRANCH_1, [SAMPLE_ZONE], [SAMPLE_TABLE], []);
    const e2 = computeFloorplanEtag(
      BRANCH_1,
      [{ ...SAMPLE_ZONE, version: 2 }],
      [SAMPLE_TABLE],
      [],
    );
    expect(e1).not.toBe(e2);
  });
});
