import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthActor, AuthVerifier } from '../services/admin-users.js';
import { PayrollError, type PayrollService } from '../services/payroll.js';

const REAUTH_MAX_AGE_SECONDS = 5 * 60;
const CLOCK_SKEW_SECONDS = 60;

const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const PeriodCodeSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

const IdParamsSchema = z.object({ id: z.guid() });
const BranchFilterQuerySchema = z.object({ branch_id: z.guid().optional() });

const CreateContractBodySchema = z
  .object({
    user_id: z.guid(),
    branch_id: z.guid(),
    pay_type: z.enum(['hourly', 'monthly']),
    base_rate_vnd: z.number().int().positive(),
    standard_hours_per_month: z.number().int().min(1).max(312).optional(),
    allowance_vnd: z.number().int().min(0).optional(),
    non_taxable_allowance_vnd: z.number().int().min(0).optional(),
    insurance_base_vnd: z.number().int().min(0).nullable().optional(),
    has_mandatory_insurance: z.boolean().optional(),
    dependents_count: z.number().int().min(0).max(20).optional(),
    effective_from: IsoDateSchema,
    effective_to: IsoDateSchema.nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
  })
  .strict()
  .refine(
    (d) => !d.effective_to || d.effective_to >= d.effective_from,
    'effective_to must be >= effective_from',
  );

const CreatePeriodBodySchema = z
  .object({
    branch_id: z.guid(),
    period_code: PeriodCodeSchema,
    period_start: IsoDateSchema,
    period_end: IsoDateSchema,
  })
  .strict()
  .refine((d) => d.period_end >= d.period_start, 'period_end must be >= period_start');

const NoteBodySchema = z
  .object({
    note: z.string().trim().max(500).optional(),
  })
  .strict()
  .optional();

const AddAdvanceBodySchema = z
  .object({
    user_id: z.guid(),
    amount_vnd: z.number().int().positive(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

const AddDeductionBodySchema = z
  .object({
    user_id: z.guid(),
    kind: z.enum(['deduction', 'bonus', 'prior_adjustment']),
    amount_vnd: z.number().int(),
    reason: z.string().trim().min(3).max(500),
    reference_period_id: z.guid().nullable().optional(),
  })
  .strict()
  .refine(
    (d) => (d.kind === 'prior_adjustment' ? d.amount_vnd !== 0 : d.amount_vnd > 0),
    'Invalid deduction amount_vnd for kind',
  );

export interface PayrollRouteDeps {
  authVerifier: AuthVerifier;
  payrollService: PayrollService;
  rateLimitMax: number;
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

export function registerPayrollRoutes(app: FastifyInstance, deps: PayrollRouteDeps): void {
  const actorMap = new WeakMap<FastifyRequest, AuthActor>();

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
        event: 'payroll_auth_denied',
        statusCode,
        code,
        method: request.method,
        url: request.url,
        actorId: actor?.id ?? null,
        actorRole: actor?.role ?? null,
      },
      'Payroll access denied',
    );
    reply.status(statusCode).send({ error: { code, message } });
  }

  async function verifyActiveActor(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<AuthActor | null> {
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

    actorMap.set(request, actor);
    return actor;
  }

  async function requireAuthenticated(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await verifyActiveActor(request, reply);
  }

  async function requireManagerOrAdminAal2(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const actor = await verifyActiveActor(request, reply);
    if (!actor) return;

    if (actor.role === 'staff') {
      denyAuth(request, reply, 403, 'FORBIDDEN', 'Manager or admin privileges required', actor);
      return;
    }
    if (actor.role === 'admin' && actor.aal !== 'aal2') {
      denyAuth(
        request,
        reply,
        403,
        'MFA_AAL2_REQUIRED',
        'MFA verification (AAL2) is required for admin payroll access',
        actor,
      );
    }
  }

  async function requireAdminAal2(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const actor = await verifyActiveActor(request, reply);
    if (!actor) return;

    if (actor.role !== 'admin') {
      denyAuth(request, reply, 403, 'FORBIDDEN', 'Admin privileges required', actor);
      return;
    }
    if (actor.aal !== 'aal2') {
      denyAuth(
        request,
        reply,
        403,
        'MFA_AAL2_REQUIRED',
        'MFA verification (AAL2) is required for payroll operations',
        actor,
      );
    }
  }

  async function requireAdminAal2Reauth(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const actor = await verifyActiveActor(request, reply);
    if (!actor) return;

    if (actor.role !== 'admin') {
      denyAuth(request, reply, 403, 'FORBIDDEN', 'Admin privileges required', actor);
      return;
    }
    if (actor.aal !== 'aal2') {
      denyAuth(
        request,
        reply,
        403,
        'MFA_AAL2_REQUIRED',
        'MFA verification (AAL2) is required to approve or lock payroll',
        actor,
      );
      return;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (!isRecentPasswordAuth(actor.passwordAuthAt, nowSec)) {
      denyAuth(
        request,
        reply,
        403,
        'REAUTH_REQUIRED',
        'Recent password verification (within 5 minutes) is required to approve or lock payroll',
        actor,
      );
    }
  }

  async function requirePayslipViewer(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const actor = await verifyActiveActor(request, reply);
    if (!actor) return;

    if (actor.role === 'manager') {
      denyAuth(
        request,
        reply,
        403,
        'FORBIDDEN',
        'Managers are not permitted to view salary or payslip amounts',
        actor,
      );
      return;
    }
    if (actor.role === 'admin' && actor.aal !== 'aal2') {
      denyAuth(
        request,
        reply,
        403,
        'MFA_AAL2_REQUIRED',
        'MFA verification (AAL2) is required for admin payslip access',
        actor,
      );
    }
  }

  function handlePayrollError(err: unknown, reply: FastifyReply) {
    if (err instanceof PayrollError) {
      return reply.status(err.statusCode).send({
        error: { code: err.code, message: err.message },
      });
    }
    throw err;
  }

  const rateLimitConfig = {
    rateLimit: {
      max: deps.rateLimitMax,
      timeWindow: '1 minute',
    },
  };

  // ── Contracts (Admin + AAL2 only) ──
  app.get(
    '/payroll/contracts',
    { config: rateLimitConfig, preHandler: requireAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const query = BranchFilterQuerySchema.safeParse(request.query);
      if (!query.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid query' } });
      }
      try {
        const contracts = await deps.payrollService.listContracts(actor, query.data.branch_id);
        return reply.status(200).send({ contracts });
      } catch (err) {
        return handlePayrollError(err, reply);
      }
    },
  );

  app.post(
    '/payroll/contracts',
    { config: rateLimitConfig, preHandler: requireAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const parsed = CreateContractBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: { code: 'VALIDATION_ERROR', message: 'Invalid employment contract payload' },
        });
      }
      try {
        const contract = await deps.payrollService.createContract(actor, parsed.data);
        return reply.status(201).send({ contract });
      } catch (err) {
        return handlePayrollError(err, reply);
      }
    },
  );

  // ── Periods ──
  app.get(
    '/payroll/periods',
    { config: rateLimitConfig, preHandler: requireAuthenticated },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      if (actor.role === 'admin' && actor.aal !== 'aal2') {
        denyAuth(request, reply, 403, 'MFA_AAL2_REQUIRED', 'MFA verification (AAL2) required', actor);
        return;
      }
      const query = BranchFilterQuerySchema.safeParse(request.query);
      if (!query.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid query' } });
      }
      try {
        const periods = await deps.payrollService.listPeriods(actor, query.data.branch_id);
        return reply.status(200).send({ periods });
      } catch (err) {
        return handlePayrollError(err, reply);
      }
    },
  );

  app.post(
    '/payroll/periods',
    { config: rateLimitConfig, preHandler: requireAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const parsed = CreatePeriodBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: { code: 'VALIDATION_ERROR', message: 'Invalid payroll period payload' },
        });
      }
      try {
        const period = await deps.payrollService.createPeriod(actor, parsed.data);
        return reply.status(201).send({ period });
      } catch (err) {
        return handlePayrollError(err, reply);
      }
    },
  );

  // Manager (own branch) & Admin (aal2): Hours ONLY, zero VND amounts
  app.get(
    '/payroll/periods/:id/hours',
    { config: rateLimitConfig, preHandler: requireManagerOrAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const params = IdParamsSchema.safeParse(request.params);
      if (!params.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid period id' } });
      }
      try {
        const data = await deps.payrollService.getPeriodHours(actor, params.data.id);
        return reply.status(200).send(data);
      } catch (err) {
        return handlePayrollError(err, reply);
      }
    },
  );

  // Manager (own branch) & Admin (aal2): draft -> reviewed
  app.post(
    '/payroll/periods/:id/review',
    { config: rateLimitConfig, preHandler: requireManagerOrAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const params = IdParamsSchema.safeParse(request.params);
      const body = NoteBodySchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid review payload' } });
      }
      try {
        const period = await deps.payrollService.reviewPeriod(actor, params.data.id, body.data?.note);
        return reply.status(200).send({ period });
      } catch (err) {
        return handlePayrollError(err, reply);
      }
    },
  );

  // Advances & deductions (Admin + AAL2)
  app.post(
    '/payroll/periods/:id/advances',
    { config: rateLimitConfig, preHandler: requireAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const params = IdParamsSchema.safeParse(request.params);
      const body = AddAdvanceBodySchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid advance payload' } });
      }
      try {
        const created = await deps.payrollService.addAdvance(actor, params.data.id, body.data);
        return reply.status(201).send(created);
      } catch (err) {
        return handlePayrollError(err, reply);
      }
    },
  );

  app.post(
    '/payroll/periods/:id/deductions',
    { config: rateLimitConfig, preHandler: requireAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const params = IdParamsSchema.safeParse(request.params);
      const body = AddDeductionBodySchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid deduction payload' } });
      }
      try {
        const created = await deps.payrollService.addDeduction(actor, params.data.id, body.data);
        return reply.status(201).send(created);
      } catch (err) {
        return handlePayrollError(err, reply);
      }
    },
  );

  // Calculate payslips (Admin + AAL2)
  app.post(
    '/payroll/periods/:id/calculate',
    { config: rateLimitConfig, preHandler: requireAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const params = IdParamsSchema.safeParse(request.params);
      if (!params.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid period id' } });
      }
      try {
        const result = await deps.payrollService.calculatePeriod(actor, params.data.id);
        return reply.status(200).send(result);
      } catch (err) {
        return handlePayrollError(err, reply);
      }
    },
  );

  // Approve (Admin + AAL2 + recent password re-auth <= 5m)
  app.post(
    '/payroll/periods/:id/approve',
    { config: rateLimitConfig, preHandler: requireAdminAal2Reauth },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const params = IdParamsSchema.safeParse(request.params);
      const body = NoteBodySchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid approve payload' } });
      }
      try {
        const period = await deps.payrollService.approvePeriod(actor, params.data.id, body.data?.note);
        return reply.status(200).send({ period });
      } catch (err) {
        return handlePayrollError(err, reply);
      }
    },
  );

  // Lock (Admin + AAL2 + recent password re-auth <= 5m)
  app.post(
    '/payroll/periods/:id/lock',
    { config: rateLimitConfig, preHandler: requireAdminAal2Reauth },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const params = IdParamsSchema.safeParse(request.params);
      if (!params.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid period id' } });
      }
      try {
        const period = await deps.payrollService.lockPeriod(actor, params.data.id);
        return reply.status(200).send({ period });
      } catch (err) {
        return handlePayrollError(err, reply);
      }
    },
  );

  // Period payslips (Admin + AAL2 ONLY — Manager strictly forbidden)
  app.get(
    '/payroll/periods/:id/payslips',
    { config: rateLimitConfig, preHandler: requireAdminAal2 },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const params = IdParamsSchema.safeParse(request.params);
      if (!params.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid period id' } });
      }
      try {
        const payslips = await deps.payrollService.listPeriodPayslips(actor, params.data.id);
        return reply.status(200).send({ payslips });
      } catch (err) {
        return handlePayrollError(err, reply);
      }
    },
  );

  // Staff own locked payslips (Manager strictly forbidden)
  app.get(
    '/payroll/payslips/me',
    { config: rateLimitConfig, preHandler: requirePayslipViewer },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      try {
        const payslips = await deps.payrollService.listMyPayslips(actor);
        return reply.status(200).send({ payslips });
      } catch (err) {
        return handlePayrollError(err, reply);
      }
    },
  );

  // Payslip detail (logs PAYSLIP_VIEW to audit_log)
  app.get(
    '/payroll/payslips/:id',
    { config: rateLimitConfig, preHandler: requirePayslipViewer },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const params = IdParamsSchema.safeParse(request.params);
      if (!params.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid payslip id' } });
      }
      try {
        const payslip = await deps.payrollService.getPayslipDetail(actor, params.data.id);
        return reply.status(200).send({ payslip });
      } catch (err) {
        return handlePayrollError(err, reply);
      }
    },
  );

  // Payslip PDF export (logs PAYSLIP_EXPORT_PDF to audit_log)
  app.get(
    '/payroll/payslips/:id/pdf',
    { config: rateLimitConfig, preHandler: requirePayslipViewer },
    async (request, reply) => {
      const actor = actorMap.get(request)!;
      const params = IdParamsSchema.safeParse(request.params);
      if (!params.success) {
        return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid payslip id' } });
      }
      try {
        const { filename, pdf } = await deps.payrollService.exportPayslipPdf(actor, params.data.id);
        return reply
          .status(200)
          .header('Content-Type', 'application/pdf')
          .header('Content-Disposition', `attachment; filename="${filename}"`)
          .header('Cache-Control', 'no-store')
          .send(pdf);
      } catch (err) {
        return handlePayrollError(err, reply);
      }
    },
  );
}
