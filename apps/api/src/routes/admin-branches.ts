import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  AdminUserDomainError,
  type AuthActor,
  type AuthVerifier,
} from '../services/admin-users.js';
import type { AdminBranchService } from '../services/admin-branches.js';

const BranchIdParamsSchema = z.object({
  id: z.guid(),
});

const WageRegionSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);

const CreateBranchBodySchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    address: z.string().trim().max(300).nullable().optional(),
    wage_region: WageRegionSchema.default(1),
    lat: z.number().min(-90).max(90).nullable().optional(),
    lng: z.number().min(-180).max(180).nullable().optional(),
    geofence_m: z.number().int().min(10).max(1000).default(100),
    opening_hours: z.string().trim().max(120).nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .strict();

const UpdateBranchBodySchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    address: z.string().trim().max(300).nullable().optional(),
    wage_region: WageRegionSchema.optional(),
    lat: z.number().min(-90).max(90).nullable().optional(),
    lng: z.number().min(-180).max(180).nullable().optional(),
    geofence_m: z.number().int().min(10).max(1000).optional(),
    opening_hours: z.string().trim().max(120).nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) => Object.values(data).some((v) => v !== undefined),
    'At least one field must be provided',
  );

export interface AdminBranchRouteDeps {
  authVerifier: AuthVerifier;
  adminBranchService: AdminBranchService;
  rateLimitMax: number;
}

function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match?.[1]?.trim() || null;
}

export function registerAdminBranchRoutes(
  app: FastifyInstance,
  deps: AdminBranchRouteDeps,
): void {
  const actorMap = new WeakMap<FastifyRequest, AuthActor>();

  async function requireAuth(
    request: FastifyRequest,
    reply: FastifyReply,
    allowManager: boolean,
  ): Promise<void> {
    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      return;
    }
    const actor = await deps.authVerifier.verifyBearerToken(token);
    if (!actor) {
      reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Invalid or expired token' } });
      return;
    }
    if (!actor.isActive) {
      reply.status(403).send({ error: { code: 'ACCOUNT_INACTIVE', message: 'Account is deactivated' } });
      return;
    }
    const allowed = actor.role === 'admin' || (allowManager && actor.role === 'manager');
    if (!allowed) {
      reply.status(403).send({ error: { code: 'FORBIDDEN', message: 'Admin privileges required' } });
      return;
    }
    if (actor.aal !== 'aal2') {
      reply.status(403).send({
        error: { code: 'MFA_AAL2_REQUIRED', message: 'MFA verification (AAL2) is required' },
      });
      return;
    }
    actorMap.set(request, actor);
  }

  const rateLimit = {
    rateLimit: {
      max: deps.rateLimitMax,
      timeWindow: '1 minute',
    },
  };

  app.get(
    '/admin/branches',
    {
      config: { rateLimit: { max: Math.max(deps.rateLimitMax * 3, 30), timeWindow: '1 minute' } },
      preHandler: (req, rep) => requireAuth(req, rep, true),
    },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      const branches = await deps.adminBranchService.listBranches(actor);
      return reply.status(200).send({ branches });
    },
  );

  app.post(
    '/admin/branches',
    {
      config: rateLimit,
      preHandler: (req, rep) => requireAuth(req, rep, false),
    },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      const parsed = CreateBranchBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: { code: 'VALIDATION_ERROR', message: 'Invalid branch payload' },
        });
      }
      const branch = await deps.adminBranchService.createBranch(actor, parsed.data);
      return reply.status(201).send({ branch });
    },
  );

  app.patch(
    '/admin/branches/:id',
    {
      config: rateLimit,
      preHandler: (req, rep) => requireAuth(req, rep, false),
    },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      const parsedParams = BranchIdParamsSchema.safeParse(request.params);
      const parsedBody = UpdateBranchBodySchema.safeParse(request.body);
      if (!parsedParams.success || !parsedBody.success) {
        return reply.status(400).send({
          error: { code: 'VALIDATION_ERROR', message: 'Invalid branch update payload' },
        });
      }
      const branch = await deps.adminBranchService.updateBranch(
        actor,
        parsedParams.data.id,
        parsedBody.data,
      );
      if (!branch) {
        return reply.status(404).send({
          error: { code: 'NOT_FOUND', message: 'Branch not found' },
        });
      }
      return reply.status(200).send({ branch });
    },
  );

  app.delete(
    '/admin/branches/:id',
    {
      config: rateLimit,
      preHandler: (req, rep) => requireAuth(req, rep, false),
    },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      const parsedParams = BranchIdParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: { code: 'VALIDATION_ERROR', message: 'Invalid branch id' },
        });
      }
      try {
        await deps.adminBranchService.deleteBranch(actor, parsedParams.data.id);
        return reply.status(200).send({ ok: true });
      } catch (err) {
        if (err instanceof AdminUserDomainError) {
          return reply.status(err.statusCode).send({
            error: { code: err.code, message: err.message },
          });
        }
        throw err;
      }
    },
  );
}
