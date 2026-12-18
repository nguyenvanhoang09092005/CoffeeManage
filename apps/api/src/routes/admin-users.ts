import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type {
  AdminUserService,
  AuthActor,
  AuthVerifier,
} from '../services/admin-users.js';

const RoleSchema = z.enum(['admin', 'manager', 'staff']);

const CreateUserBodySchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: z.string().min(12).max(128),
    full_name: z.string().trim().min(1).max(120),
    phone: z.string().trim().min(8).max(20).optional(),
    role: RoleSchema,
    branch_id: z.guid(),
  })
  .strict();

const UserIdParamsSchema = z.object({
  id: z.guid(),
});

const UpdateUserAccessBodySchema = z
  .object({
    role: RoleSchema.optional(),
    branch_id: z.guid().optional(),
    is_active: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.role !== undefined ||
      data.branch_id !== undefined ||
      data.is_active !== undefined,
    'At least one field (role, branch_id, is_active) must be provided',
  );

export interface AdminUserRouteDeps {
  authVerifier: AuthVerifier;
  adminUserService: AdminUserService;
  rateLimitMax: number;
}

function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match?.[1]?.trim() || null;
}

export function registerAdminUserRoutes(
  app: FastifyInstance,
  deps: AdminUserRouteDeps,
): void {
  const actorMap = new WeakMap<FastifyRequest, AuthActor>();

  async function requireAdminAal2(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      reply.status(401).send({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication required',
        },
      });
      return;
    }

    const actor = await deps.authVerifier.verifyBearerToken(token);
    if (!actor) {
      reply.status(401).send({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Invalid or expired token',
        },
      });
      return;
    }

    if (!actor.isActive) {
      reply.status(403).send({
        error: {
          code: 'ACCOUNT_INACTIVE',
          message: 'Account is deactivated',
        },
      });
      return;
    }

    if (actor.role !== 'admin') {
      reply.status(403).send({
        error: {
          code: 'FORBIDDEN',
          message: 'Admin privileges required',
        },
      });
      return;
    }

    if (actor.aal !== 'aal2') {
      reply.status(403).send({
        error: {
          code: 'MFA_AAL2_REQUIRED',
          message: 'MFA verification (AAL2) is required for this operation',
        },
      });
      return;
    }

    actorMap.set(request, actor);
  }

  const strictRateLimit = {
    rateLimit: {
      max: deps.rateLimitMax,
      timeWindow: '1 minute',
    },
  };

  app.post(
    '/admin/users',
    {
      config: strictRateLimit,
      preHandler: requireAdminAal2,
    },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) {
        return reply.status(401).send({
          error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
        });
      }

      const parsed = CreateUserBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid user payload',
          },
        });
      }

      const created = await deps.adminUserService.createUser(actor, parsed.data);
      return reply.status(201).send({ user: created });
    },
  );

  app.patch(
    '/admin/users/:id',
    {
      config: strictRateLimit,
      preHandler: requireAdminAal2,
    },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) {
        return reply.status(401).send({
          error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
        });
      }

      const parsedParams = UserIdParamsSchema.safeParse(request.params);
      const parsedBody = UpdateUserAccessBodySchema.safeParse(request.body);
      if (!parsedParams.success || !parsedBody.success) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid user access update payload',
          },
        });
      }

      const targetId = parsedParams.data.id;
      const patch = parsedBody.data;
      if (
        targetId === actor.id &&
        (patch.is_active === false || (patch.role !== undefined && patch.role !== 'admin'))
      ) {
        return reply.status(400).send({
          error: {
            code: 'SELF_LOCKOUT_FORBIDDEN',
            message: 'Admin cannot deactivate or demote their own account',
          },
        });
      }

      const updated = await deps.adminUserService.updateUserAccess(
        actor,
        targetId,
        patch,
      );
      if (!updated) {
        return reply.status(404).send({
          error: {
            code: 'NOT_FOUND',
            message: 'User not found',
          },
        });
      }

      return reply.status(200).send({ user: updated });
    },
  );
}
