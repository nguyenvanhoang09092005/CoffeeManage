import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthActor, AuthVerifier } from '../services/admin-users.js';
import { FloorplanError, type FloorplanService } from '../services/floorplan.js';

const TableShapeSchema = z.enum(['square', 'rectangle', 'round', 'oval', 'bar', 'sofa']);
const DecorKindSchema = z.enum(['wall', 'door', 'counter', 'plant', 'window', 'pillar']);
const ColorSchema = z.string().trim().max(32).nullable().optional();

const BranchQuerySchema = z.object({
  branch_id: z.guid().optional(),
});

const IdParamsSchema = z.object({
  id: z.guid(),
});

const CreateZoneBodySchema = z
  .object({
    branch_id: z.guid().optional(),
    name: z.string().trim().min(1).max(80),
    sort_order: z.number().int().min(0).max(999).optional(),
    canvas_width: z.number().int().min(400).max(4000).optional(),
    canvas_height: z.number().int().min(300).max(3000).optional(),
    grid_size: z.number().int().min(10).max(100).optional(),
  })
  .strict();

const UpdateZoneBodySchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    sort_order: z.number().int().min(0).max(999).optional(),
    canvas_width: z.number().int().min(400).max(4000).optional(),
    canvas_height: z.number().int().min(300).max(3000).optional(),
    grid_size: z.number().int().min(10).max(100).optional(),
    is_active: z.boolean().optional(),
  })
  .strict()
  .refine((d) => Object.values(d).some((v) => v !== undefined), 'At least one field required');

const CreateTableBodySchema = z
  .object({
    branch_id: z.guid().optional(),
    zone_id: z.guid(),
    name: z.string().trim().min(1).max(60),
    seats: z.number().int().min(1).max(50).optional(),
    shape: TableShapeSchema.optional(),
    width: z.number().int().min(40).max(600).optional(),
    height: z.number().int().min(40).max(600).optional(),
    pos_x: z.number().int().min(0).max(4000).optional(),
    pos_y: z.number().int().min(0).max(3000).optional(),
    rotation: z.number().int().min(-360).max(360).optional(),
    color: ColorSchema,
    badge_label: z.string().trim().max(32).nullable().optional(),
    is_locked: z.boolean().optional(),
    sort_order: z.number().int().min(0).max(9999).optional(),
  })
  .strict();

const BulkCreateTablesBodySchema = z
  .object({
    branch_id: z.guid().optional(),
    zone_id: z.guid(),
    prefix: z.string().trim().min(1).max(40).default('Bàn '),
    start_num: z.number().int().min(1).max(999).default(1),
    count: z.number().int().min(1).max(50),
    seats: z.number().int().min(1).max(50).default(4),
    shape: TableShapeSchema.default('square'),
  })
  .strict();

const UpdateTableBodySchema = z
  .object({
    zone_id: z.guid().optional(),
    name: z.string().trim().min(1).max(60).optional(),
    seats: z.number().int().min(1).max(50).optional(),
    shape: TableShapeSchema.optional(),
    width: z.number().int().min(40).max(600).optional(),
    height: z.number().int().min(40).max(600).optional(),
    pos_x: z.number().int().min(0).max(4000).optional(),
    pos_y: z.number().int().min(0).max(3000).optional(),
    rotation: z.number().int().min(-360).max(360).optional(),
    color: ColorSchema,
    badge_label: z.string().trim().max(32).nullable().optional(),
    is_locked: z.boolean().optional(),
    sort_order: z.number().int().min(0).max(9999).optional(),
  })
  .strict()
  .refine((d) => Object.values(d).some((v) => v !== undefined), 'At least one field required');

const SaveZoneLayoutBodySchema = z
  .object({
    branch_id: z.guid().optional(),
    expected_version: z.number().int().min(1).optional(),
    tables: z
      .array(
        z
          .object({
            id: z.guid().nullable().optional(),
            name: z.string().trim().min(1).max(60),
            seats: z.number().int().min(1).max(50),
            shape: TableShapeSchema,
            width: z.number().int().min(40).max(600),
            height: z.number().int().min(40).max(600),
            pos_x: z.number().int().min(0).max(4000),
            pos_y: z.number().int().min(0).max(3000),
            rotation: z.number().int().min(-360).max(360),
            color: ColorSchema,
            badge_label: z.string().trim().max(32).nullable().optional(),
            is_locked: z.boolean().optional(),
            sort_order: z.number().int().min(0).max(9999).optional(),
          })
          .strict(),
      )
      .max(300),
    decor: z
      .array(
        z
          .object({
            id: z.guid().nullable().optional(),
            kind: DecorKindSchema,
            label: z.string().trim().max(60).nullable().optional(),
            pos_x: z.number().int().min(0).max(4000),
            pos_y: z.number().int().min(0).max(3000),
            width: z.number().int().min(10).max(2000),
            height: z.number().int().min(10).max(2000),
            rotation: z.number().int().min(-360).max(360),
            color: ColorSchema,
            sort_order: z.number().int().min(0).max(9999).optional(),
          })
          .strict(),
      )
      .max(300),
  })
  .strict();

export interface FloorplanRouteDeps {
  authVerifier: AuthVerifier;
  floorplanService: FloorplanService;
  rateLimitMax: number;
}

function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match?.[1]?.trim() || null;
}

function sendFloorplanError(reply: FastifyReply, err: unknown) {
  if (err instanceof FloorplanError) {
    return reply.status(err.statusCode).send({
      error: { code: err.code, message: err.message },
    });
  }
  throw err;
}

export function registerFloorplanRoutes(app: FastifyInstance, deps: FloorplanRouteDeps): void {
  const actorMap = new WeakMap<FastifyRequest, AuthActor>();

  async function requireAuthenticated(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      return;
    }
    const actor = await deps.authVerifier.verifyBearerToken(token);
    if (!actor || !actor.isActive) {
      reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Invalid or inactive session' } });
      return;
    }
    actorMap.set(request, actor);
  }

  async function requireManagerUp(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await requireAuthenticated(request, reply);
    if (reply.sent) return;
    const actor = actorMap.get(request);
    if (!actor || (actor.role !== 'admin' && actor.role !== 'manager')) {
      reply.status(403).send({
        error: { code: 'FORBIDDEN', message: 'Chỉ Admin hoặc Quản lý mới được chỉnh sửa sơ đồ bàn.' },
      });
      return;
    }
    if (actor.aal !== 'aal2') {
      reply.status(403).send({
        error: { code: 'MFA_AAL2_REQUIRED', message: 'Cần xác minh MFA trước khi chỉnh sửa sơ đồ bàn.' },
      });
    }
  }

  // GET /ops/floorplan — cached floorplan snapshot with ETag + 304 support
  app.get(
    '/ops/floorplan',
    {
      config: { rateLimit: { max: Math.max(deps.rateLimitMax * 4, 120), timeWindow: '1 minute' } },
      preHandler: requireAuthenticated,
    },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });

      const parsed = BranchQuerySchema.safeParse(request.query ?? {});
      if (!parsed.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid branch_id' } });
      }

      const targetBranchId = parsed.data.branch_id ?? actor.branchId;
      if (!targetBranchId) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'branch_id required' } });
      }
      if (actor.role !== 'admin' && targetBranchId !== actor.branchId) {
        return reply.status(403).send({ error: { code: 'FORBIDDEN', message: 'Cross-branch access denied' } });
      }

      try {
        const snapshot = await deps.floorplanService.getBranchFloorplan(targetBranchId);
        reply.header('ETag', snapshot.etag);
        reply.header('Cache-Control', 'private, max-age=15');
        if (request.headers['if-none-match'] === snapshot.etag) {
          return reply.status(304).send();
        }
        return reply.status(200).send(snapshot);
      } catch (err) {
        return sendFloorplanError(reply, err);
      }
    },
  );

  // POST /ops/floorplan/zones
  app.post(
    '/ops/floorplan/zones',
    {
      config: { rateLimit: { max: deps.rateLimitMax, timeWindow: '1 minute' } },
      preHandler: requireManagerUp,
    },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const parsed = CreateZoneBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid zone payload' },
        });
      }
      const targetBranchId = parsed.data.branch_id ?? actor.branchId;
      if (!targetBranchId) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'branch_id required' } });
      }
      if (actor.role !== 'admin' && targetBranchId !== actor.branchId) {
        return reply.status(403).send({ error: { code: 'FORBIDDEN', message: 'Cross-branch access denied' } });
      }
      try {
        const zone = await deps.floorplanService.createZone(actor, {
          ...parsed.data,
          branch_id: targetBranchId,
        });
        return reply.status(201).send({ zone });
      } catch (err) {
        return sendFloorplanError(reply, err);
      }
    },
  );

  // PATCH /ops/floorplan/zones/:id
  app.patch(
    '/ops/floorplan/zones/:id',
    {
      config: { rateLimit: { max: deps.rateLimitMax, timeWindow: '1 minute' } },
      preHandler: requireManagerUp,
    },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const params = IdParamsSchema.safeParse(request.params);
      const body = UpdateZoneBodySchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.status(400).send({
          error: { code: 'VALIDATION_ERROR', message: 'Invalid zone update payload' },
        });
      }
      try {
        const zone = await deps.floorplanService.updateZone(actor, params.data.id, body.data);
        return reply.status(200).send({ zone });
      } catch (err) {
        return sendFloorplanError(reply, err);
      }
    },
  );

  // DELETE /ops/floorplan/zones/:id (soft archive)
  app.delete(
    '/ops/floorplan/zones/:id',
    {
      config: { rateLimit: { max: deps.rateLimitMax, timeWindow: '1 minute' } },
      preHandler: requireManagerUp,
    },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const params = IdParamsSchema.safeParse(request.params);
      if (!params.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid zone id' } });
      }
      try {
        const archived = await deps.floorplanService.archiveZone(actor, params.data.id);
        return reply.status(200).send({ archived });
      } catch (err) {
        return sendFloorplanError(reply, err);
      }
    },
  );

  // POST /ops/floorplan/tables
  app.post(
    '/ops/floorplan/tables',
    {
      config: { rateLimit: { max: deps.rateLimitMax, timeWindow: '1 minute' } },
      preHandler: requireManagerUp,
    },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const parsed = CreateTableBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid table payload' },
        });
      }
      const targetBranchId = parsed.data.branch_id ?? actor.branchId;
      if (!targetBranchId) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'branch_id required' } });
      }
      if (actor.role !== 'admin' && targetBranchId !== actor.branchId) {
        return reply.status(403).send({ error: { code: 'FORBIDDEN', message: 'Cross-branch access denied' } });
      }
      try {
        const table = await deps.floorplanService.createTable(actor, {
          ...parsed.data,
          branch_id: targetBranchId,
        });
        return reply.status(201).send({ table });
      } catch (err) {
        return sendFloorplanError(reply, err);
      }
    },
  );

  // POST /ops/floorplan/tables/bulk
  app.post(
    '/ops/floorplan/tables/bulk',
    {
      config: { rateLimit: { max: deps.rateLimitMax, timeWindow: '1 minute' } },
      preHandler: requireManagerUp,
    },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const parsed = BulkCreateTablesBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid bulk payload' },
        });
      }
      const targetBranchId = parsed.data.branch_id ?? actor.branchId;
      if (!targetBranchId) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'branch_id required' } });
      }
      if (actor.role !== 'admin' && targetBranchId !== actor.branchId) {
        return reply.status(403).send({ error: { code: 'FORBIDDEN', message: 'Cross-branch access denied' } });
      }
      try {
        const result = await deps.floorplanService.bulkCreateTables(actor, {
          ...parsed.data,
          branch_id: targetBranchId,
        });
        return reply.status(201).send(result);
      } catch (err) {
        return sendFloorplanError(reply, err);
      }
    },
  );

  // PATCH /ops/floorplan/tables/:id
  app.patch(
    '/ops/floorplan/tables/:id',
    {
      config: { rateLimit: { max: deps.rateLimitMax, timeWindow: '1 minute' } },
      preHandler: requireManagerUp,
    },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const params = IdParamsSchema.safeParse(request.params);
      const body = UpdateTableBodySchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid table update payload' } });
      }
      try {
        const table = await deps.floorplanService.updateTable(actor, params.data.id, body.data);
        return reply.status(200).send({ table });
      } catch (err) {
        return sendFloorplanError(reply, err);
      }
    },
  );

  // DELETE /ops/floorplan/tables/:id (soft archive)
  app.delete(
    '/ops/floorplan/tables/:id',
    {
      config: { rateLimit: { max: deps.rateLimitMax, timeWindow: '1 minute' } },
      preHandler: requireManagerUp,
    },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const params = IdParamsSchema.safeParse(request.params);
      if (!params.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid table id' } });
      }
      try {
        const archived = await deps.floorplanService.archiveTable(actor, params.data.id);
        return reply.status(200).send({ archived });
      } catch (err) {
        return sendFloorplanError(reply, err);
      }
    },
  );

  // POST /ops/floorplan/zones/:id/layout — single atomic save for floorplan editor
  app.post(
    '/ops/floorplan/zones/:id/layout',
    {
      config: { rateLimit: { max: deps.rateLimitMax, timeWindow: '1 minute' } },
      preHandler: requireManagerUp,
    },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const params = IdParamsSchema.safeParse(request.params);
      const body = SaveZoneLayoutBodySchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: !body.success ? body.error.issues[0]?.message ?? 'Invalid layout payload' : 'Invalid zone id',
          },
        });
      }
      const targetBranchId = body.data.branch_id ?? actor.branchId;
      if (!targetBranchId) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'branch_id required' } });
      }
      if (actor.role !== 'admin' && targetBranchId !== actor.branchId) {
        return reply.status(403).send({ error: { code: 'FORBIDDEN', message: 'Cross-branch access denied' } });
      }
      try {
        const result = await deps.floorplanService.saveZoneLayout(actor, {
          branch_id: targetBranchId,
          zone_id: params.data.id,
          expected_version: body.data.expected_version,
          tables: body.data.tables,
          decor: body.data.decor,
        });
        return reply.status(200).send(result);
      } catch (err) {
        return sendFloorplanError(reply, err);
      }
    },
  );
}
