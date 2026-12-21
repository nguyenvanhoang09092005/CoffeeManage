import { registerRoleOperationRoutes } from './routes/role-operations.js';
declare module 'fastify' { interface FastifyContextConfig { roles?: import('./services/admin-users.js').AppRole[] } }
import { endpointRoles, enforceEndpointScope } from './services/endpoint-policy.js';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { cacheAuthVerifier } from './services/auth-cache.js';
import Fastify, { type FastifyInstance } from 'fastify';
import { createClient } from '@supabase/supabase-js';
import type { ApiEnv } from './config/env.js';
import { registerAdminBranchRoutes } from './routes/admin-branches.js';
import { registerAdminSettingsRoutes } from './routes/admin-settings.js';
import { registerAdminUserRoutes } from './routes/admin-users.js';
import { registerFloorplanRoutes } from './routes/floorplan.js';
import { registerMediaRoutes } from './routes/media.js';
import { registerPayrollRoutes } from './routes/payroll.js';
import { registerReportRoutes } from './routes/reports.js';
import type { CloudinaryConfig } from './services/cloudinary.js';
import {
  createSupabaseReportService,
  type ReportService,
} from './services/reports.js';
import {
  createSupabasePayrollService,
  type PayrollService,
} from './services/payroll.js';
import {
  createSupabaseAdminBranchService,
  type AdminBranchService,
} from './services/admin-branches.js';
import { attachExtendedAdminUserMethods } from './services/admin-users-extended.js';
import {
  createSupabaseAppSettingsService,
  type AppSettingsService,
} from './services/app-settings.js';
import {
  createSupabaseFloorplanService,
  type FloorplanService,
} from './services/floorplan.js';
import { createEmailProvider } from './services/email-provider.js';
import {
  createSupabaseAdminClients,
  UpstreamAuthError,
  type AdminUserService,
  type AuthVerifier,
} from './services/admin-users.js';

export const LOG_REDACT_PATHS: string[] = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.body.password',
  'req.body.current_password',
  '*.password',
  '*.*.password',
  '*.current_password',
  '*.temporary_password',
  '*.default_new_user_password',
  '*.defaultNewUserPassword',
  '*.smtpPass',
  '*.new_password',
  '*.token',
  '*.*.token',
  '*.access_token',
  '*.refresh_token',
  '*.cccd',
  '*.bank_account',
  '*.serviceRoleKey',
  '*.apiSecret',
  '*.cloudinaryApiSecret',
  '*.phone',
  '*.email',
  '*.full_name',
  '*.salary',
  '*.net_pay',
  '*.gross_pay',
  '*.base_rate_vnd',
  '*.gross_vnd',
  '*.net_vnd',
  '*.pit_vnd',
  '*.amount_vnd',
];

export interface LogDestinationStream {
  write(msg: string): void;
}

export interface BuildAppOptions {
  logger?: boolean;
  loggerStream?: LogDestinationStream;
  authVerifier?: AuthVerifier;
  adminUserService?: AdminUserService;
  adminBranchService?: AdminBranchService;
  appSettingsService?: AppSettingsService;
  floorplanService?: FloorplanService;
  payrollService?: PayrollService;
  reportService?: ReportService;
  adminRateLimitMax?: number;
  mediaRateLimitMax?: number;
  payrollRateLimitMax?: number;
  reportSummaryRateLimitMax?: number;
  reportExportRateLimitMax?: number;
  healthCheck?: () => Promise<Record<string, 'ok' | 'error'>>;
}

export function buildApp(config: ApiEnv, options: BuildAppOptions = {}): FastifyInstance {
  let cachedAuth: ReturnType<typeof cacheAuthVerifier> | undefined;
  const enableLogger = options.logger ?? true;

  const app = Fastify({
    bodyLimit: 102_400,
    requestTimeout: 15_000,
    trustProxy: config.trustProxy,
    logger: enableLogger
      ? {
          level: config.appEnv === 'production' ? 'info' : 'debug',
          redact: {
            paths: LOG_REDACT_PATHS,
            censor: '[REDACTED]',
          },
          ...(options.loggerStream ? { stream: options.loggerStream } : {}),
        }
      : false,
  });

  const allowedOrigins = new Set(config.allowedOrigins);

  app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
    frameguard: { action: 'deny' },
    hsts: {
      maxAge: 31_536_000,
      includeSubDomains: true,
    },
  });
  app.register(rateLimit, {
    global: true,
    max: 100,
    timeWindow: '1 minute',
    keyGenerator: async request => {
      const token=/^Bearer\s+(.+)$/i.exec(request.headers.authorization??'')?.[1];
      const actor=token&&cachedAuth?await cachedAuth.verifyBearerToken(token):null;
      return actor?.isActive ? `user:${actor.id}` : `ip:${request.ip}`;
    },
    errorResponseBuilder: (_request, context) => ({
      statusCode: context.statusCode,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests',
      },
    }),
  });
  app.register(cors, {
    // Browser preflights must allow the methods used by our API routes.
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, false);
        return;
      }
      callback(null, allowedOrigins.has(origin));
    },
    credentials: true,
  });

  app.setNotFoundHandler((_request, reply) => {
    reply.status(404).send({
      error: {
        code: 'NOT_FOUND',
        message: 'Resource not found',
      },
    });
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof UpstreamAuthError) {
      request.log.error({ err: error, code: error.code }, 'Upstream authentication provider error');
      reply.status(502).send({
        error: {
          code: error.code,
          message: 'Authentication provider error',
        },
      });
      return;
    }

    const statusCode =
      typeof (error as { statusCode?: unknown }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;

    if (statusCode === 429) {
      reply.status(429).send({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests',
        },
      });
      return;
    }

    if (statusCode === 413) {
      reply.status(413).send({
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Payload exceeds maximum allowed size',
        },
      });
      return;
    }

    if (statusCode === 400 || statusCode === 415) {
      reply.status(statusCode).send({
        error: {
          code: 'BAD_REQUEST',
          message: 'Invalid request payload or content type',
        },
      });
      return;
    }

    request.log.error({ err: error }, 'Unhandled request error');
    reply.status(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    });
  });

  const healthHandler = async (_request: unknown, reply: { status: (code: number) => { send: (body: unknown) => unknown } }) => {
    const basePayload = {
      env: config.appEnv,
      serverTime: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    };

    if (!options.healthCheck) {
      return {
        status: 'ok',
        ...basePayload,
        checks: { api: 'ok' },
      };
    }

    try {
      const checks = await options.healthCheck();
      const hasError = Object.values(checks).some((value) => value !== 'ok');
      if (hasError) {
        return reply.status(503).send({
          status: 'degraded',
          ...basePayload,
          checks,
        });
      }
      return {
        status: 'ok',
        ...basePayload,
        checks,
      };
    } catch {
      return reply.status(503).send({
        status: 'degraded',
        ...basePayload,
        checks: { database: 'error' },
      });
    }
  };

  app.get('/health', healthHandler);
  app.get('/healthz', healthHandler);

  let authVerifier = options.authVerifier;
  let adminUserService = options.adminUserService;
  let adminBranchService = options.adminBranchService;
  let appSettingsService = options.appSettingsService;
  let floorplanService = options.floorplanService;
  let payrollService = options.payrollService;
  let reportService = options.reportService;

  if (
    (!authVerifier ||
      !adminUserService ||
      !adminBranchService ||
      !appSettingsService ||
      !floorplanService ||
      !payrollService ||
      !reportService) &&
    config.supabaseUrl &&
    config.supabaseServiceRoleKey
  ) {
    const clients = createSupabaseAdminClients(
      config.supabaseUrl,
      config.supabaseServiceRoleKey,
      config.supabaseAnonKey,
    );
    authVerifier = authVerifier ?? clients.authVerifier;
    appSettingsService =
      appSettingsService ??
      createSupabaseAppSettingsService(
        config.supabaseUrl,
        config.supabaseServiceRoleKey,
        config.defaultNewUserPassword,
      );
    if (!adminUserService) {
      const serviceClient = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const emailProvider = createEmailProvider({
        smtpHost: config.smtpHost,
        smtpPort: config.smtpPort,
        smtpUser: config.smtpUser,
        smtpPass: config.smtpPass,
        smtpFrom: config.smtpFrom,
      });
      adminUserService = attachExtendedAdminUserMethods({
        supabase: serviceClient,
        baseService: clients.adminUserService,
        appSettingsService,
        emailProvider,
        webBaseUrl: config.webBaseUrl ?? config.allowedOrigins[0] ?? 'http://localhost:5173',
        appDownloadUrl: config.appDownloadUrl,
      });
    }
    adminBranchService =
      adminBranchService ??
      createSupabaseAdminBranchService(config.supabaseUrl, config.supabaseServiceRoleKey);
    floorplanService =
      floorplanService ??
      createSupabaseFloorplanService(config.supabaseUrl, config.supabaseServiceRoleKey);
    payrollService =
      payrollService ??
      createSupabasePayrollService(config.supabaseUrl, config.supabaseServiceRoleKey);
    reportService =
      reportService ??
      createSupabaseReportService(
        config.supabaseUrl,
        config.supabaseServiceRoleKey,
        config.supabaseAnonKey,
      );
  }

  if (authVerifier) {
    cachedAuth=cacheAuthVerifier(authVerifier, 0);
    authVerifier=cachedAuth;
    app.addHook('onResponse', async (request,reply)=>{
      const token=/^Bearer\s+(.+)$/i.exec(request.headers.authorization??'')?.[1];
      if(token && [401,403].includes(reply.statusCode))cachedAuth?.invalidateToken(token);
      if(token && reply.statusCode===403 && authVerifier?.recordAccessDenied) {
        const actor=await authVerifier.verifyBearerToken(token);
        if(actor)await authVerifier.recordAccessDenied(actor,request.routeOptions.url ?? 'unknown');
      }
      if(request.method!=='GET' && request.url.startsWith('/admin/users') && reply.statusCode<300)cachedAuth?.clear();
    });
  }
  if (authVerifier) {
    const verify = authVerifier;
    app.addHook('preHandler', async (request, reply) => {
      const path = request.url.split('?')[0] ?? '';
      if (request.method === 'OPTIONS' || path === '/health' || path === '/healthz') return;
      // Unknown/unregistered routes stay 404; all registered application routes deny by default.
      if (!request.routeOptions.url) return;
      const token = /^Bearer\s+(.+)$/i.exec(request.headers.authorization ?? '')?.[1];
      const actor = token ? await verify.verifyBearerToken(token) : null;
      if (!actor) { request.log.warn({code:'UNAUTHORIZED'},'admin_auth_denied'); return reply.status(401).send({error:{code:'UNAUTHORIZED',message:'Authentication required'}}); }
      if (!actor.isActive) return reply.status(403).send({error:{code:'ACCOUNT_INACTIVE',message:'Account inactive'}});
      const roles = request.routeOptions.config.roles ?? endpointRoles(request.method,path);
      if (!enforceEndpointScope(actor,request.query) || !enforceEndpointScope(actor,request.body)) return reply.status(403).send({error:{code:path.startsWith('/reports/')?'BRANCH_FORBIDDEN':'FORBIDDEN',message:'Cross-branch access denied'}});
      if (!roles.includes(actor.role)) {
        request.log.warn({code:'FORBIDDEN'},'admin_auth_denied');
        return reply.status(403).send({error:{code:'FORBIDDEN',message:'Access denied'}});
      }
    });
    for (const area of ['staff','manager','admin'] as const) {
      app.get(`/${area}/context`, async request => {
        const token = /^Bearer\s+(.+)$/i.exec(request.headers.authorization ?? '')![1]!;
        const actor = (await verify.verifyBearerToken(token))!;
        return { role:actor.role, branch_id:actor.branchId };
      });
    }
  }
  if (authVerifier && config.supabaseUrl && config.supabaseAnonKey) registerRoleOperationRoutes(app,{auth:authVerifier,url:config.supabaseUrl,anon:config.supabaseAnonKey});
  if (authVerifier && reportService) {
    const verifiedAuth = authVerifier;
    const verifiedReport = reportService;
    app.register(async (scopedApp) => {
      registerReportRoutes(scopedApp, {
        authVerifier: verifiedAuth,
        reportService: verifiedReport,
        summaryRateLimitMax: options.reportSummaryRateLimitMax ?? 120,
        exportRateLimitMax: options.reportExportRateLimitMax ?? 5,
      });
    });
  }

  if (authVerifier && payrollService) {
    const verifiedAuth = authVerifier;
    const verifiedPayroll = payrollService;
    app.register(async (scopedApp) => {
      registerPayrollRoutes(scopedApp, {
        authVerifier: verifiedAuth,
        payrollService: verifiedPayroll,
        rateLimitMax: options.payrollRateLimitMax ?? 30,
      });
    });
  }

  if (authVerifier && adminUserService) {
    const verifiedAuth = authVerifier;
    const verifiedService = adminUserService;
    app.register(async (scopedApp) => {
      registerAdminUserRoutes(scopedApp, {
        authVerifier: verifiedAuth,
        adminUserService: verifiedService,
        rateLimitMax: options.adminRateLimitMax ?? 10,
      });
    });
  }

  if (authVerifier && adminBranchService) {
    const verifiedAuth = authVerifier;
    const verifiedBranchService = adminBranchService;
    app.register(async (scopedApp) => {
      registerAdminBranchRoutes(scopedApp, {
        authVerifier: verifiedAuth,
        adminBranchService: verifiedBranchService,
        rateLimitMax: options.adminRateLimitMax ?? 60,
      });
    });
  }

  if (authVerifier && appSettingsService) {
    const verifiedAuth = authVerifier;
    const verifiedSettings = appSettingsService;
    app.register(async (scopedApp) => {
      registerAdminSettingsRoutes(scopedApp, {
        authVerifier: verifiedAuth,
        appSettingsService: verifiedSettings,
        rateLimitMax: options.adminRateLimitMax ?? 30,
      });
    });
  }

  if (authVerifier && floorplanService) {
    const verifiedAuth = authVerifier;
    const verifiedFloorplan = floorplanService;
    app.register(async (scopedApp) => {
      registerFloorplanRoutes(scopedApp, {
        authVerifier: verifiedAuth,
        floorplanService: verifiedFloorplan,
        rateLimitMax: options.adminRateLimitMax ?? 60,
      });
    });
  }

  if (authVerifier) {
    const verifiedAuth = authVerifier;
    const cloudinaryConfig: CloudinaryConfig | null =
      config.cloudinaryCloudName &&
      config.cloudinaryApiKey &&
      config.cloudinaryApiSecret
        ? {
            cloudName: config.cloudinaryCloudName,
            apiKey: config.cloudinaryApiKey,
            apiSecret: config.cloudinaryApiSecret,
          }
        : null;

    app.register(async (scopedApp) => {
      registerMediaRoutes(scopedApp, {
        authVerifier: verifiedAuth,
        cloudinaryConfig,
        rateLimitMax: options.mediaRateLimitMax ?? 20,
      });
    });
  }

  return app;
}
