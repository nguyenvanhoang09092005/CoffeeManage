import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type {
  AdminUserService,
  AuthActor,
  AuthVerifier,
} from '../services/admin-users.js';

const RoleSchema = z.enum(['admin', 'manager', 'staff']);

const StrongPasswordSchema = z
  .string()
  .min(12)
  .max(128)
  .refine((v) => /[a-z]/.test(v), 'Password must include a lowercase letter')
  .refine((v) => /[A-Z]/.test(v), 'Password must include an uppercase letter')
  .refine((v) => /[0-9]/.test(v), 'Password must include a digit')
  .refine((v) => /[^A-Za-z0-9]/.test(v), 'Password must include a symbol');

const CreateUserBodySchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: StrongPasswordSchema,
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

const REAUTH_MAX_AGE_SECONDS = 5 * 60;
const CLOCK_SKEW_SECONDS = 60;
const DEFAULT_LOCKOUT_THRESHOLD = 5;
const DEFAULT_LOCKOUT_DURATION_MS = 15 * 60 * 1000;

export interface AdminUserRouteDeps {
  authVerifier: AuthVerifier;
  adminUserService: AdminUserService;
  rateLimitMax: number;
  lockoutThreshold?: number;
  lockoutDurationMs?: number;
}

function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match?.[1]?.trim() || null;
}

function isRecentPasswordAuth(passwordAuthAt: number | null, nowSec: number): boolean {
  if (passwordAuthAt === null) return false;
  if (passwordAuthAt > nowSec + CLOCK_SKEW_SECONDS) return false;
  return nowSec - passwordAuthAt <= REAUTH_MAX_AGE_SECONDS;
}

export function registerAdminUserRoutes(
  app: FastifyInstance,
  deps: AdminUserRouteDeps,
): void {
  const actorMap = new WeakMap<FastifyRequest, AuthActor>();
  const lockoutThreshold = deps.lockoutThreshold ?? DEFAULT_LOCKOUT_THRESHOLD;
  const lockoutDurationMs = deps.lockoutDurationMs ?? DEFAULT_LOCKOUT_DURATION_MS;
  const failureTracker = new Map<string, { count: number; lockedUntilMs: number }>();

  function getLockoutKey(request: FastifyRequest, actor?: AuthActor | null): string {
    return actor?.id ? `actor:${actor.id}` : `ip:${request.ip}`;
  }

  function isLockedOut(key: string, nowMs: number): boolean {
    const entry = failureTracker.get(key);
    if (!entry) return false;
    if (entry.lockedUntilMs > nowMs) return true;
    if (entry.lockedUntilMs > 0 && entry.lockedUntilMs <= nowMs) {
      failureTracker.delete(key);
    }
    return false;
  }

  function recordAuthFailure(key: string, nowMs: number): boolean {
    const current = failureTracker.get(key) ?? { count: 0, lockedUntilMs: 0 };
    const nextCount = current.count + 1;
    if (nextCount >= lockoutThreshold) {
      failureTracker.set(key, { count: nextCount, lockedUntilMs: nowMs + lockoutDurationMs });
      return true;
    }
    failureTracker.set(key, { count: nextCount, lockedUntilMs: 0 });
    return false;
  }

  function clearAuthFailures(key: string): void {
    failureTracker.delete(key);
  }

  function denyAuth(
    request: FastifyRequest,
    reply: FastifyReply,
    statusCode: 401 | 403 | 429,
    code: string,
    message: string,
    actor?: AuthActor | null,
  ): void {
    request.log.warn(
      {
        event: 'admin_auth_denied',
        statusCode,
        code,
        method: request.method,
        url: request.url,
        actorId: actor?.id ?? null,
        actorRole: actor?.role ?? null,
      },
      'Admin access denied',
    );
    reply.status(statusCode).send({
      error: { code, message },
    });
  }

  async function requireAdminAal2(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const nowMs = Date.now();
    const ipKey = getLockoutKey(request, null);
    if (isLockedOut(ipKey, nowMs)) {
      denyAuth(
        request,
        reply,
        429,
        'ACCOUNT_TEMP_LOCKED',
        'Too many failed attempts; temporarily locked',
      );
      return;
    }

    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      recordAuthFailure(ipKey, nowMs);
      denyAuth(request, reply, 401, 'UNAUTHORIZED', 'Authentication required');
      return;
    }

    const actor = await deps.authVerifier.verifyBearerToken(token);
    if (!actor) {
      recordAuthFailure(ipKey, nowMs);
      denyAuth(request, reply, 401, 'UNAUTHORIZED', 'Invalid or expired token');
      return;
    }

    const actorKey = getLockoutKey(request, actor);
    if (isLockedOut(actorKey, nowMs)) {
      denyAuth(
        request,
        reply,
        429,
        'ACCOUNT_TEMP_LOCKED',
        'Too many failed attempts; account temporarily locked',
        actor,
      );
      return;
    }

    if (!actor.isActive) {
      recordAuthFailure(actorKey, nowMs);
      denyAuth(request, reply, 403, 'ACCOUNT_INACTIVE', 'Account is deactivated', actor);
      return;
    }

    if (actor.role !== 'admin') {
      recordAuthFailure(actorKey, nowMs);
      denyAuth(request, reply, 403, 'FORBIDDEN', 'Admin privileges required', actor);
      return;
    }

    if (actor.aal !== 'aal2') {
      recordAuthFailure(actorKey, nowMs);
      denyAuth(
        request,
        reply,
        403,
        'MFA_AAL2_REQUIRED',
        'MFA verification (AAL2) is required for this operation',
        actor,
      );
      return;
    }

    const nowSec = Math.floor(nowMs / 1000);
    if (!isRecentPasswordAuth(actor.passwordAuthAt, nowSec)) {
      recordAuthFailure(actorKey, nowMs);
      denyAuth(
        request,
        reply,
        403,
        'REAUTH_REQUIRED',
        'Recent password verification (within 5 minutes) is required for this operation',
        actor,
      );
      return;
    }

    clearAuthFailures(ipKey);
    clearAuthFailures(actorKey);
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
