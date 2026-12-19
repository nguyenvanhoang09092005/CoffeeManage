import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  AdminUserDomainError,
  type AdminUserService,
  type AuthActor,
  type AuthVerifier,
} from '../services/admin-users.js';

const RoleSchema = z.enum(['admin', 'manager', 'staff']);
const GenderSchema = z.enum(['male', 'female', 'other']);
const ContractTypeSchema = z.enum(['full_time', 'part_time', 'probation', 'seasonal']);
const PayTypeSchema = z.enum(['hourly', 'monthly']);
const StatusSchema = z.enum([
  'active',
  'suspended',
  'locked',
  'offboarded',
  'pending_activation',
]);

const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const CccdSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{9}([0-9]{3})?$/, 'CCCD phải gồm 9 hoặc 12 chữ số');

const StrongPasswordSchema = z
  .string()
  .min(12)
  .max(128)
  .refine((v) => /[a-z]/.test(v), 'Password must include a lowercase letter')
  .refine((v) => /[A-Z]/.test(v), 'Password must include an uppercase letter')
  .refine((v) => /[0-9]/.test(v), 'Password must include a digit')
  .refine((v) => /[^A-Za-z0-9]/.test(v), 'Password must include a symbol');

const ContractInputSchema = z
  .object({
    contract_type: ContractTypeSchema,
    pay_type: PayTypeSchema,
    base_rate_vnd: z.number().int().positive(),
    effective_from: IsoDateSchema.optional(),
    note: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

const CreateUserBodySchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: StrongPasswordSchema.optional(),
    full_name: z.string().trim().min(1).max(120),
    phone: z.string().trim().min(8).max(20).nullable().optional(),
    date_of_birth: IsoDateSchema.nullable().optional(),
    gender: GenderSchema.nullable().optional(),
    cccd: CccdSchema.nullable().optional(),
    address: z.string().trim().max(300).nullable().optional(),
    emergency_contact: z.string().trim().max(200).nullable().optional(),
    job_title: z.string().trim().max(100).nullable().optional(),
    hired_at: IsoDateSchema.nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    role: RoleSchema,
    branch_id: z.guid(),
    must_change_password: z.boolean().optional(),
    contract: ContractInputSchema.optional(),
  })
  .strict();

const UserIdParamsSchema = z.object({
  id: z.guid(),
});

const ListUsersQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  role: RoleSchema.optional(),
  branch_id: z.guid().optional(),
  status: StatusSchema.optional(),
  page: z.coerce.number().int().min(1).max(1000).optional(),
  page_size: z.coerce.number().int().min(1).max(100).optional(),
});

const UpdateUserAccessBodySchema = z
  .object({
    full_name: z.string().trim().min(1).max(120).optional(),
    phone: z.string().trim().min(8).max(20).nullable().optional(),
    date_of_birth: IsoDateSchema.nullable().optional(),
    gender: GenderSchema.nullable().optional(),
    cccd: CccdSchema.nullable().optional(),
    address: z.string().trim().max(300).nullable().optional(),
    emergency_contact: z.string().trim().max(200).nullable().optional(),
    job_title: z.string().trim().max(100).nullable().optional(),
    hired_at: IsoDateSchema.nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    role: RoleSchema.optional(),
    branch_id: z.guid().optional(),
    is_active: z.boolean().optional(),
    current_password: z.string().min(1).max(128).optional(),
    contract: ContractInputSchema.optional(),
  })
  .strict()
  .refine(
    (data) =>
      Object.entries(data).some(([k, v]) => k !== 'current_password' && v !== undefined),
    'At least one updatable field must be provided',
  );

const SuspendBodySchema = z
  .object({
    reason: z.string().trim().min(3).max(300),
    suspended_until: z.string().datetime().nullable().optional(),
  })
  .strict();

const ReasonBodySchema = z
  .object({
    reason: z.string().trim().max(300).optional(),
  })
  .strict()
  .optional();

const ResetPasswordBodySchema = z
  .object({
    mode: z.enum(['temp_password', 'email']).default('temp_password'),
  })
  .strict();

const DeleteQuerySchema = z.object({
  hard: z.enum(['true', 'false']).optional(),
});

const DeleteBodySchema = z
  .object({
    reason: z.string().trim().max(300).optional(),
    confirm_email: z.string().trim().email().max(254).optional(),
  })
  .strict()
  .optional();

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

function handleDomainError(reply: FastifyReply, err: unknown): boolean {
  if (err instanceof AdminUserDomainError) {
    reply.status(err.statusCode).send({
      error: { code: err.code, message: err.message },
    });
    return true;
  }
  return false;
}

export function registerAdminUserRoutes(
  app: FastifyInstance,
  deps: AdminUserRouteDeps,
): void {
  const actorMap = new WeakMap<FastifyRequest, AuthActor>();
  const lockoutThreshold = deps.lockoutThreshold ?? DEFAULT_LOCKOUT_THRESHOLD;
  const lockoutDurationMs = deps.lockoutDurationMs ?? DEFAULT_LOCKOUT_DURATION_MS;
  const failureTracker = new Map<string, { count: number; lockedUntilMs: number; updatedAtMs: number }>();
  const MAX_FAILURE_TRACKER_ENTRIES = 5000;

  function pruneFailureTracker(nowMs: number): void {
    if (failureTracker.size < MAX_FAILURE_TRACKER_ENTRIES) return;
    for (const [k, v] of failureTracker) {
      if (
        (v.lockedUntilMs > 0 && v.lockedUntilMs <= nowMs) ||
        nowMs - v.updatedAtMs > lockoutDurationMs
      ) {
        failureTracker.delete(k);
      }
    }
    if (failureTracker.size >= MAX_FAILURE_TRACKER_ENTRIES) {
      const oldestKey = failureTracker.keys().next().value;
      if (oldestKey !== undefined) failureTracker.delete(oldestKey);
    }
  }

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
    pruneFailureTracker(nowMs);
    const current = failureTracker.get(key) ?? { count: 0, lockedUntilMs: 0, updatedAtMs: nowMs };
    const nextCount = current.count + 1;
    if (nextCount >= lockoutThreshold) {
      failureTracker.set(key, {
        count: nextCount,
        lockedUntilMs: nowMs + lockoutDurationMs,
        updatedAtMs: nowMs,
      });
      return true;
    }
    failureTracker.set(key, { count: nextCount, lockedUntilMs: 0, updatedAtMs: nowMs });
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

  async function verifyAccess(
    request: FastifyRequest,
    reply: FastifyReply,
    options: { allowManager?: boolean; requireRecentReauth: boolean },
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

    const roleAllowed =
      actor.role === 'admin' || (Boolean(options.allowManager) && actor.role === 'manager');
    if (!roleAllowed) {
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

    if (options.requireRecentReauth) {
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
    }

    clearAuthFailures(ipKey);
    clearAuthFailures(actorKey);
    actorMap.set(request, actor);
  }

  async function requireAdminAal2(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    await verifyAccess(request, reply, { allowManager: false, requireRecentReauth: true });
  }

  async function requireManagerOrAdminAal2Read(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    await verifyAccess(request, reply, { allowManager: true, requireRecentReauth: false });
  }

  const strictRateLimit = {
    rateLimit: {
      max: deps.rateLimitMax,
      timeWindow: '1 minute',
    },
  };

  const readRateLimit = {
    rateLimit: {
      max: Math.max(deps.rateLimitMax * 3, 30),
      timeWindow: '1 minute',
    },
  };

  // GET /admin/users — Admin sees all; Manager sees own branch read-only (no salary/CCCD)
  app.get(
    '/admin/users',
    {
      config: readRateLimit,
      preHandler: requireManagerOrAdminAal2Read,
    },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) {
        return reply.status(401).send({
          error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
        });
      }
      if (!deps.adminUserService.listUsers) {
        return reply.status(501).send({
          error: { code: 'NOT_IMPLEMENTED', message: 'User listing is not configured' },
        });
      }
      const parsedQuery = ListUsersQuerySchema.safeParse(request.query ?? {});
      if (!parsedQuery.success) {
        return reply.status(400).send({
          error: { code: 'VALIDATION_ERROR', message: 'Invalid query parameters' },
        });
      }
      const result = await deps.adminUserService.listUsers(actor, parsedQuery.data);
      if (Array.isArray(result)) {
        return reply.status(200).send({
          users: result,
          total: result.length,
          page: 1,
          page_size: result.length || 20,
        });
      }
      return reply.status(200).send(result);
    },
  );

  // GET /admin/users/:id — User detail + audit history (admin) or branch-scoped read-only (manager)
  app.get(
    '/admin/users/:id',
    {
      config: readRateLimit,
      preHandler: requireManagerOrAdminAal2Read,
    },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) {
        return reply.status(401).send({
          error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
        });
      }
      if (!deps.adminUserService.getUserDetail) {
        return reply.status(501).send({
          error: { code: 'NOT_IMPLEMENTED', message: 'User detail is not configured' },
        });
      }
      const parsedParams = UserIdParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: { code: 'VALIDATION_ERROR', message: 'Invalid user id' },
        });
      }
      try {
        const user = await deps.adminUserService.getUserDetail(actor, parsedParams.data.id);
        if (!user) {
          return reply.status(404).send({
            error: { code: 'NOT_FOUND', message: 'User not found' },
          });
        }
        return reply.status(200).send({ user });
      } catch (err) {
        if (handleDomainError(reply, err)) return;
        throw err;
      }
    },
  );

  // POST /admin/users — Create user (admin + aal2 + reauth)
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

      try {
        const created = await deps.adminUserService.createUser(actor, parsed.data);
        return reply.status(201).send({
          user: created,
          ...(created.temporary_password
            ? { temporary_password: created.temporary_password }
            : {}),
        });
      } catch (err) {
        if (handleDomainError(reply, err)) return;
        throw err;
      }
    },
  );

  // PATCH /admin/users/:id — Update profile / role / branch / contract (admin + aal2 + reauth)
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

      // Granting admin role requires re-entering current password when verifyPassword is configured
      if (patch.role === 'admin' && deps.authVerifier.verifyPassword) {
        if (!patch.current_password || !actor.email) {
          return reply.status(403).send({
            error: {
              code: 'ADMIN_ROLE_PASSWORD_REQUIRED',
              message: 'Phải nhập lại mật khẩu hiện tại của bạn để cấp quyền Quản trị viên',
            },
          });
        }
        const ok = await deps.authVerifier.verifyPassword(actor.email, patch.current_password);
        if (!ok) {
          return reply.status(403).send({
            error: {
              code: 'REAUTH_PASSWORD_INVALID',
              message: 'Mật khẩu xác nhận không chính xác',
            },
          });
        }
      }

      try {
        const updated = await deps.adminUserService.updateUserAccess(actor, targetId, patch);
        if (!updated) {
          return reply.status(404).send({
            error: {
              code: 'NOT_FOUND',
              message: 'User not found',
            },
          });
        }
        return reply.status(200).send({ user: updated });
      } catch (err) {
        if (handleDomainError(reply, err)) return;
        throw err;
      }
    },
  );

  // POST /admin/users/:id/suspend
  app.post(
    '/admin/users/:id/suspend',
    { config: strictRateLimit, preHandler: requireAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      if (!deps.adminUserService.suspendUser) {
        return reply.status(501).send({ error: { code: 'NOT_IMPLEMENTED', message: 'Suspend not configured' } });
      }
      const parsedParams = UserIdParamsSchema.safeParse(request.params);
      const parsedBody = SuspendBodySchema.safeParse(request.body);
      if (!parsedParams.success || !parsedBody.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid suspend payload' } });
      }
      if (parsedParams.data.id === actor.id) {
        return reply.status(400).send({ error: { code: 'SELF_LOCKOUT_FORBIDDEN', message: 'Cannot suspend own account' } });
      }
      try {
        await deps.adminUserService.suspendUser(actor, parsedParams.data.id, parsedBody.data);
        return reply.status(200).send({ ok: true });
      } catch (err) {
        if (handleDomainError(reply, err)) return;
        throw err;
      }
    },
  );

  // POST /admin/users/:id/lock
  app.post(
    '/admin/users/:id/lock',
    { config: strictRateLimit, preHandler: requireAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      if (!deps.adminUserService.lockUser) {
        return reply.status(501).send({ error: { code: 'NOT_IMPLEMENTED', message: 'Lock not configured' } });
      }
      const parsedParams = UserIdParamsSchema.safeParse(request.params);
      const parsedBody = ReasonBodySchema.safeParse(request.body);
      if (!parsedParams.success || !parsedBody.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid lock payload' } });
      }
      if (parsedParams.data.id === actor.id) {
        return reply.status(400).send({ error: { code: 'SELF_LOCKOUT_FORBIDDEN', message: 'Cannot lock own account' } });
      }
      try {
        await deps.adminUserService.lockUser(actor, parsedParams.data.id, parsedBody.data?.reason);
        return reply.status(200).send({ ok: true });
      } catch (err) {
        if (handleDomainError(reply, err)) return;
        throw err;
      }
    },
  );

  // POST /admin/users/:id/unlock
  app.post(
    '/admin/users/:id/unlock',
    { config: strictRateLimit, preHandler: requireAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      if (!deps.adminUserService.unlockUser) {
        return reply.status(501).send({ error: { code: 'NOT_IMPLEMENTED', message: 'Unlock not configured' } });
      }
      const parsedParams = UserIdParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid user id' } });
      }
      try {
        await deps.adminUserService.unlockUser(actor, parsedParams.data.id);
        return reply.status(200).send({ ok: true });
      } catch (err) {
        if (handleDomainError(reply, err)) return;
        throw err;
      }
    },
  );

  // POST /admin/users/:id/reset-password
  app.post(
    '/admin/users/:id/reset-password',
    { config: strictRateLimit, preHandler: requireAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      if (!deps.adminUserService.resetPassword) {
        return reply.status(501).send({ error: { code: 'NOT_IMPLEMENTED', message: 'Reset password not configured' } });
      }
      const parsedParams = UserIdParamsSchema.safeParse(request.params);
      const parsedBody = ResetPasswordBodySchema.safeParse(request.body ?? {});
      if (!parsedParams.success || !parsedBody.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid reset password payload' } });
      }
      try {
        const result = await deps.adminUserService.resetPassword(
          actor,
          parsedParams.data.id,
          parsedBody.data.mode,
        );
        return reply.status(200).send(result);
      } catch (err) {
        if (handleDomainError(reply, err)) return;
        throw err;
      }
    },
  );

  // POST /admin/users/:id/force-logout
  app.post(
    '/admin/users/:id/force-logout',
    { config: strictRateLimit, preHandler: requireAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      if (!deps.adminUserService.forceLogout) {
        return reply.status(501).send({ error: { code: 'NOT_IMPLEMENTED', message: 'Force logout not configured' } });
      }
      const parsedParams = UserIdParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid user id' } });
      }
      try {
        await deps.adminUserService.forceLogout(actor, parsedParams.data.id);
        return reply.status(200).send({ ok: true });
      } catch (err) {
        if (handleDomainError(reply, err)) return;
        throw err;
      }
    },
  );

  // POST /admin/users/:id/reset-mfa
  app.post(
    '/admin/users/:id/reset-mfa',
    { config: strictRateLimit, preHandler: requireAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      if (!deps.adminUserService.resetMfa) {
        return reply.status(501).send({ error: { code: 'NOT_IMPLEMENTED', message: 'Reset MFA not configured' } });
      }
      const parsedParams = UserIdParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid user id' } });
      }
      if (parsedParams.data.id === actor.id) {
        return reply.status(400).send({ error: { code: 'SELF_LOCKOUT_FORBIDDEN', message: 'Cannot reset own MFA via admin endpoint' } });
      }
      try {
        const res = await deps.adminUserService.resetMfa(actor, parsedParams.data.id);
        return reply.status(200).send(res);
      } catch (err) {
        if (handleDomainError(reply, err)) return;
        throw err;
      }
    },
  );

  // POST /admin/users/:id/offboard
  app.post(
    '/admin/users/:id/offboard',
    { config: strictRateLimit, preHandler: requireAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      if (!deps.adminUserService.offboardUser) {
        return reply.status(501).send({ error: { code: 'NOT_IMPLEMENTED', message: 'Offboard not configured' } });
      }
      const parsedParams = UserIdParamsSchema.safeParse(request.params);
      const parsedBody = ReasonBodySchema.safeParse(request.body);
      if (!parsedParams.success || !parsedBody.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid offboard payload' } });
      }
      if (parsedParams.data.id === actor.id) {
        return reply.status(400).send({ error: { code: 'SELF_LOCKOUT_FORBIDDEN', message: 'Cannot offboard own account' } });
      }
      try {
        await deps.adminUserService.offboardUser(actor, parsedParams.data.id, parsedBody.data?.reason);
        return reply.status(200).send({ ok: true });
      } catch (err) {
        if (handleDomainError(reply, err)) return;
        throw err;
      }
    },
  );

  // DELETE /admin/users/:id — Soft delete (default) or hard delete (?hard=true + confirm_email)
  app.delete(
    '/admin/users/:id',
    { config: strictRateLimit, preHandler: requireAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });

      const parsedParams = UserIdParamsSchema.safeParse(request.params);
      const parsedQuery = DeleteQuerySchema.safeParse(request.query ?? {});
      const parsedBody = DeleteBodySchema.safeParse(request.body);
      if (!parsedParams.success || !parsedQuery.success || !parsedBody.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid delete payload' } });
      }
      if (parsedParams.data.id === actor.id) {
        return reply.status(400).send({ error: { code: 'SELF_LOCKOUT_FORBIDDEN', message: 'Cannot delete own account' } });
      }

      const isHard = parsedQuery.data.hard === 'true';
      try {
        if (isHard) {
          if (!deps.adminUserService.hardDeleteUser) {
            return reply.status(501).send({ error: { code: 'NOT_IMPLEMENTED', message: 'Hard delete not configured' } });
          }
          const confirmEmail = parsedBody.data?.confirm_email;
          if (!confirmEmail) {
            return reply.status(400).send({
              error: { code: 'VALIDATION_ERROR', message: 'confirm_email is required for permanent deletion' },
            });
          }
          await deps.adminUserService.hardDeleteUser(actor, parsedParams.data.id, confirmEmail);
        } else {
          if (!deps.adminUserService.softDeleteUser) {
            return reply.status(501).send({ error: { code: 'NOT_IMPLEMENTED', message: 'Soft delete not configured' } });
          }
          await deps.adminUserService.softDeleteUser(actor, parsedParams.data.id, parsedBody.data?.reason);
        }
        return reply.status(200).send({ ok: true, mode: isHard ? 'hard' : 'soft' });
      } catch (err) {
        if (handleDomainError(reply, err)) return;
        throw err;
      }
    },
  );
}
