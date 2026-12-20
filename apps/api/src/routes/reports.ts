import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthActor, AuthVerifier } from '../services/admin-users.js';
import { buildCsvBuffer, buildXlsxBuffer } from '../services/report-export.js';
import {
  buildReportExportSheets,
  ReportServiceError,
  type ReportFilters,
  type ReportService,
} from '../services/reports.js';

const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function parseDateRange(from: string, to: string): boolean {
  const fromMs = Date.parse(`${from}T00:00:00Z`);
  const toMs = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return false;
  if (toMs < fromMs) return false;
  const diffDays = (toMs - fromMs) / (24 * 60 * 60 * 1000);
  return diffDays <= 366;
}

const ReportQuerySchema = z
  .object({
    from: IsoDateSchema,
    to: IsoDateSchema,
    branch_id: z.guid().optional(),
  })
  .strict()
  .refine((d) => parseDateRange(d.from, d.to), 'Invalid date range (from <= to, max 366 days)');

const ReportExportQuerySchema = z
  .object({
    format: z.enum(['csv', 'xlsx']),
    from: IsoDateSchema,
    to: IsoDateSchema,
    branch_id: z.guid().optional(),
  })
  .strict()
  .refine((d) => parseDateRange(d.from, d.to), 'Invalid date range (from <= to, max 366 days)');

export interface ReportRouteDeps {
  authVerifier: AuthVerifier;
  reportService: ReportService;
  summaryRateLimitMax: number;
  exportRateLimitMax: number;
}

function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match?.[1]?.trim() || null;
}

export function registerReportRoutes(app: FastifyInstance, deps: ReportRouteDeps): void {
  const authStateMap = new WeakMap<FastifyRequest, { actor: AuthActor; token: string }>();

  function denyAuth(
    request: FastifyRequest,
    reply: FastifyReply,
    statusCode: 401 | 403,
    code: string,
    message: string,
    actor?: AuthActor | null,
  ): void {
    request.log.warn(
      {
        event: 'reports_auth_denied',
        statusCode,
        code,
        method: request.method,
        url: request.url,
        actorId: actor?.id ?? null,
        actorRole: actor?.role ?? null,
      },
      'Reports access denied',
    );
    reply.status(statusCode).send({ error: { code, message } });
  }

  async function verifyManagerOrAdmin(
    request: FastifyRequest,
    reply: FastifyReply,
    requireAal2: boolean,
  ): Promise<{ actor: AuthActor; token: string } | null> {
    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      denyAuth(request, reply, 401, 'UNAUTHORIZED', 'Authentication required');
      return null;
    }

    const actor = await deps.authVerifier.verifyBearerToken(token);
    if (!actor) {
      denyAuth(request, reply, 401, 'UNAUTHORIZED', 'Invalid or expired token');
      return null;
    }

    if (!actor.isActive) {
      denyAuth(request, reply, 403, 'ACCOUNT_INACTIVE', 'Account is deactivated', actor);
      return null;
    }

    if (actor.role !== 'admin' && actor.role !== 'manager') {
      denyAuth(request, reply, 403, 'FORBIDDEN', 'Manager or admin privileges required', actor);
      return null;
    }

    if (requireAal2 && actor.aal !== 'aal2') {
      denyAuth(request, reply, 403, 'MFA_REQUIRED', 'MFA (aal2) is required to export reports', actor);
      return null;
    }

    const state = { actor, token };
    authStateMap.set(request, state);
    return state;
  }

  function resolveScopedBranch(
    actor: AuthActor,
    requestedBranchId: string | undefined,
    request: FastifyRequest,
    reply: FastifyReply,
  ): { ok: true; branchId: string | null } | { ok: false } {
    if (actor.role === 'manager') {
      if (!actor.branchId) {
        denyAuth(request, reply, 403, 'BRANCH_FORBIDDEN', 'Manager has no assigned branch', actor);
        return { ok: false };
      }
      if (requestedBranchId && requestedBranchId !== actor.branchId) {
        denyAuth(
          request,
          reply,
          403,
          'BRANCH_FORBIDDEN',
          'Managers can only access reports for their own branch',
          actor,
        );
        return { ok: false };
      }
      return { ok: true, branchId: actor.branchId };
    }
    return { ok: true, branchId: requestedBranchId ?? null };
  }

  function handleServiceError(error: unknown, reply: FastifyReply): void {
    if (error instanceof ReportServiceError) {
      reply.status(error.statusCode).send({
        error: { code: error.code, message: error.message },
      });
      return;
    }
    throw error;
  }

  app.get(
    '/reports/summary',
    {
      config: {
        rateLimit: {
          max: deps.summaryRateLimitMax,
          timeWindow: '1 minute',
        },
      },
      preHandler: async (request, reply) => {
        await verifyManagerOrAdmin(request, reply, false);
      },
    },
    async (request, reply) => {
      const state = authStateMap.get(request);
      if (!state) return;

      const parsed = ReportQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        reply.status(400).send({
          error: { code: 'BAD_REQUEST', message: 'Invalid report query parameters' },
        });
        return;
      }

      const scoped = resolveScopedBranch(state.actor, parsed.data.branch_id, request, reply);
      if (!scoped.ok) return;

      const filters: ReportFilters = {
        from: parsed.data.from,
        to: parsed.data.to,
        branchId: scoped.branchId,
      };

      try {
        const data = await deps.reportService.getDashboardSummary(
          state.actor,
          state.token,
          filters,
        );
        reply.status(200).send(data);
      } catch (err) {
        handleServiceError(err, reply);
      }
    },
  );

  app.post(
    '/reports/refresh',
    {
      config: {
        rateLimit: {
          max: deps.exportRateLimitMax,
          timeWindow: '1 minute',
        },
      },
      preHandler: async (request, reply) => {
        await verifyManagerOrAdmin(request, reply, false);
      },
    },
    async (request, reply) => {
      const state = authStateMap.get(request);
      if (!state) return;

      try {
        const fastOnly = (request.query as Record<string, unknown>)?.fast_only === 'true';
        const result = await deps.reportService.refreshReports(state.actor, state.token, fastOnly);
        reply.status(200).send(result);
      } catch (err) {
        handleServiceError(err, reply);
      }
    },
  );

  app.get(
    '/reports/export',
    {
      config: {
        rateLimit: {
          max: deps.exportRateLimitMax,
          timeWindow: '1 minute',
        },
      },
      preHandler: async (request, reply) => {
        await verifyManagerOrAdmin(request, reply, true);
      },
    },
    async (request, reply) => {
      const state = authStateMap.get(request);
      if (!state) return;

      const parsed = ReportExportQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        reply.status(400).send({
          error: { code: 'BAD_REQUEST', message: 'Invalid report export query parameters' },
        });
        return;
      }

      const scoped = resolveScopedBranch(state.actor, parsed.data.branch_id, request, reply);
      if (!scoped.ok) return;

      const filters: ReportFilters = {
        from: parsed.data.from,
        to: parsed.data.to,
        branchId: scoped.branchId,
      };

      try {
        const data = await deps.reportService.getDashboardSummary(
          state.actor,
          state.token,
          filters,
        );
        const sheets = buildReportExportSheets(data);
        const rowCount = sheets.reduce((acc, s) => acc + s.rows.length, 0);
        const exportedAt = new Date().toISOString();

        await deps.reportService.recordExportAudit(state.actor, {
          exportedAt,
          format: parsed.data.format,
          from: filters.from,
          to: filters.to,
          branchId: filters.branchId,
          rowCount,
        });

        const safeFileBase = `bao-cao-${filters.from}_${filters.to}`;
        if (parsed.data.format === 'csv') {
          const buf = buildCsvBuffer(sheets);
          reply
            .status(200)
            .header('Content-Type', 'text/csv; charset=utf-8')
            .header('Content-Disposition', `attachment; filename="${safeFileBase}.csv"`)
            .header('Cache-Control', 'no-store')
            .send(buf);
          return;
        }

        const buf = buildXlsxBuffer(sheets);
        reply
          .status(200)
          .header(
            'Content-Type',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          )
          .header('Content-Disposition', `attachment; filename="${safeFileBase}.xlsx"`)
          .header('Cache-Control', 'no-store')
          .send(buf);
      } catch (err) {
        handleServiceError(err, reply);
      }
    },
  );
}
