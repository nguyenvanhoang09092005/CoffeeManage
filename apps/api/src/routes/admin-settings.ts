import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthActor, AuthVerifier } from '../services/admin-users.js';
import type { AppSettingsService } from '../services/app-settings.js';

const StrongPasswordSchema = z
  .string()
  .min(12, 'Mật khẩu phải dài tối thiểu 12 ký tự')
  .max(128)
  .refine((v) => /[a-z]/.test(v), 'Mật khẩu phải có ít nhất 1 chữ thường')
  .refine((v) => /[A-Z]/.test(v), 'Mật khẩu phải có ít nhất 1 chữ hoa')
  .refine((v) => /[0-9]/.test(v), 'Mật khẩu phải có ít nhất 1 chữ số')
  .refine((v) => /[^A-Za-z0-9]/.test(v), 'Mật khẩu phải có ít nhất 1 ký tự đặc biệt');

const UpdateSettingsBodySchema = z
  .object({
    manager_create_requires_approval: z.boolean().optional(),
    manager_daily_create_limit: z.number().int().min(1).max(200).optional(),
    manager_monthly_create_limit: z.number().int().min(1).max(2000).optional(),
    manager_invite_daily_limit: z.number().int().min(1).max(50).optional(),
    initial_password_expiry_days: z.number().int().min(0).max(90).optional(),
    print_guide_include_password: z.boolean().optional(),
    default_new_user_password: StrongPasswordSchema.optional(),
  })
  .strict()
  .refine(
    (d) => Object.values(d).some((v) => v !== undefined),
    'At least one setting field must be provided',
  );

const CheckPasswordBodySchema = z
  .object({
    new_password: z.string().min(1).max(128),
  })
  .strict();

const AuditQuerySchema = z.object({
  actor: z.guid().optional(),
  entity: z.string().trim().max(60).optional(),
  action: z.string().trim().max(80).optional(),
  from: z.string().trim().max(40).optional(),
  to: z.string().trim().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  format: z.enum(['json', 'csv']).optional(),
});

const KdsSettingQuerySchema = z.object({
  branch_id: z.guid().optional(),
});

const UpdateKdsSettingBodySchema = z
  .object({
    branch_id: z.guid().optional(),
    kds_enabled: z.boolean(),
    complete_active_kds: z.boolean().optional(),
  })
  .strict();

export interface AdminSettingsRouteDeps {
  authVerifier: AuthVerifier;
  appSettingsService: AppSettingsService;
  rateLimitMax: number;
}

function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match?.[1]?.trim() || null;
}

function csvCell(value: unknown): string {
  const s = value == null ? '' : typeof value === 'string' ? value : JSON.stringify(value);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function registerAdminSettingsRoutes(
  app: FastifyInstance,
  deps: AdminSettingsRouteDeps,
): void {
  const actorMap = new WeakMap<FastifyRequest, AuthActor>();

  async function requireAdminAal2(request: FastifyRequest, reply: FastifyReply): Promise<void> {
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
    if (actor.role !== 'admin') {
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

  // GET /admin/settings (never returns plaintext default password)
  app.get(
    '/admin/settings',
    {
      config: { rateLimit: { max: Math.max(deps.rateLimitMax * 2, 30), timeWindow: '1 minute' } },
      preHandler: requireAdminAal2,
    },
    async (_request, reply) => {
      const settings = await deps.appSettingsService.getSettings();
      return reply.status(200).send({ settings });
    },
  );

  // PATCH /admin/settings
  app.patch(
    '/admin/settings',
    {
      config: { rateLimit: { max: deps.rateLimitMax, timeWindow: '1 minute' } },
      preHandler: requireAdminAal2,
    },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });

      const parsed = UpdateSettingsBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Dữ liệu cài đặt không hợp lệ',
          },
        });
      }

      const settings = await deps.appSettingsService.updateSettings(actor, parsed.data);
      return reply.status(200).send({ settings });
    },
  );

  // POST /admin/settings/reveal-default-password (admin + aal2 + audit)
  app.post(
    '/admin/settings/reveal-default-password',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      preHandler: requireAdminAal2,
    },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });

      const password = await deps.appSettingsService.revealDefaultPassword(actor);
      return reply.status(200).send({ default_new_user_password: password });
    },
  );

  // POST /auth/check-new-password — rejects new password equal to default system password
  app.post(
    '/auth/check-new-password',
    {
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      preHandler: requireAuthenticated,
    },
    async (request, reply) => {
      const parsed = CheckPasswordBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: { code: 'VALIDATION_ERROR', message: 'Invalid password payload' },
        });
      }
      const sameAsDefault = await deps.appSettingsService.isPasswordSameAsDefault(
        parsed.data.new_password,
      );
      if (sameAsDefault) {
        return reply.status(400).send({
          error: {
            code: 'PASSWORD_MATCHES_DEFAULT',
            message: 'Mật khẩu mới không được trùng với mật khẩu mặc định của hệ thống',
          },
        });
      }
      return reply.status(200).send({ allowed: true });
    },
  );

  // GET /admin/audit — read-only audit log with filters & optional CSV export (G6.8)
  app.get(
    '/admin/audit',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      preHandler: requireAdminAal2,
    },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });

      const parsed = AuditQuerySchema.safeParse(request.query ?? {});
      if (!parsed.success) {
        return reply.status(400).send({
          error: { code: 'VALIDATION_ERROR', message: 'Invalid audit query' },
        });
      }

      const logs = await deps.appSettingsService.listAuditLogs(parsed.data);
      if (parsed.data.format === 'csv') {
        await deps.appSettingsService.writeAuditExportLog(actor, parsed.data, logs.length);
        const header = ['id', 'at', 'actor', 'actor_role', 'action', 'entity', 'entity_id', 'new_data']
          .map(csvCell)
          .join(',');
        const rows = logs.map((r) =>
          [r.id, r.at, r.actor, r.actor_role, r.action, r.entity, r.entity_id, r.new_data]
            .map(csvCell)
            .join(','),
        );
        return reply
          .header('Content-Type', 'text/csv; charset=utf-8')
          .header('Content-Disposition', 'attachment; filename="audit-log.csv"')
          .status(200)
          .send(`\uFEFF${[header, ...rows].join('\n')}`);
      }

      return reply.status(200).send({ logs });
    },
  );

  // GET /ops/kds-setting — cached branch KDS setting with ETag for all authenticated roles
  app.get(
    '/ops/kds-setting',
    {
      config: { rateLimit: { max: Math.max(deps.rateLimitMax * 4, 120), timeWindow: '1 minute' } },
      preHandler: requireAuthenticated,
    },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      if (!deps.appSettingsService.getBranchKdsSetting) {
        return reply.status(200).send({ branch_id: actor.branchId, kds_enabled: true });
      }

      const parsed = KdsSettingQuerySchema.safeParse(request.query ?? {});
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

      const setting = await deps.appSettingsService.getBranchKdsSetting(targetBranchId);
      const etag = `"kds-${setting.branch_id}-${setting.kds_enabled ? '1' : '0'}"`;
      reply.header('ETag', etag);
      reply.header('Cache-Control', 'private, max-age=15');
      if (request.headers['if-none-match'] === etag) {
        return reply.status(304).send();
      }
      return reply.status(200).send(setting);
    },
  );

  // PATCH /ops/kds-setting — manager (own branch) or admin toggles KDS workflow
  app.patch(
    '/ops/kds-setting',
    {
      config: { rateLimit: { max: deps.rateLimitMax, timeWindow: '1 minute' } },
      preHandler: requireAuthenticated,
    },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      if (actor.role !== 'admin' && actor.role !== 'manager') {
        return reply.status(403).send({ error: { code: 'FORBIDDEN', message: 'Manager or admin privileges required' } });
      }
      if (!deps.appSettingsService.setBranchKdsSetting) {
        return reply.status(501).send({ error: { code: 'NOT_IMPLEMENTED', message: 'KDS setting update unavailable' } });
      }

      const parsed = UpdateKdsSettingBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid KDS setting payload',
          },
        });
      }

      const targetBranchId = parsed.data.branch_id ?? actor.branchId;
      if (!targetBranchId) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'branch_id required' } });
      }
      if (actor.role !== 'admin' && targetBranchId !== actor.branchId) {
        return reply.status(403).send({ error: { code: 'FORBIDDEN', message: 'Manager can only update own branch' } });
      }

      const updated = await deps.appSettingsService.setBranchKdsSetting(
        actor,
        targetBranchId,
        parsed.data.kds_enabled,
        parsed.data.complete_active_kds ?? true,
      );
      return reply.status(200).send(updated);
    },
  );
}
