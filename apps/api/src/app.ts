import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import type { ApiEnv } from './config/env.js';
import { registerAdminUserRoutes } from './routes/admin-users.js';
import {
  createSupabaseAdminClients,
  type AdminUserService,
  type AuthVerifier,
} from './services/admin-users.js';

export const LOG_REDACT_PATHS: string[] = [
  'req.headers.authorization',
  'req.headers.cookie',
  '*.password',
  '*.token',
  '*.cccd',
  '*.bank_account',
  '*.serviceRoleKey',
  '*.apiSecret',
];

export interface BuildAppOptions {
  logger?: boolean;
  authVerifier?: AuthVerifier;
  adminUserService?: AdminUserService;
  adminRateLimitMax?: number;
}

export function buildApp(config: ApiEnv, options: BuildAppOptions = {}): FastifyInstance {
  const enableLogger = options.logger ?? true;

  const app = Fastify({
    bodyLimit: 102_400,
    logger: enableLogger
      ? {
          level: config.appEnv === 'production' ? 'info' : 'debug',
          redact: {
            paths: LOG_REDACT_PATHS,
            censor: '[REDACTED]',
          },
        }
      : false,
  });

  const allowedOrigins = new Set(config.allowedOrigins);

  app.register(helmet);
  app.register(rateLimit, {
    global: true,
    max: 100,
    timeWindow: '1 minute',
    errorResponseBuilder: (_request, context) => ({
      statusCode: context.statusCode,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests',
      },
    }),
  });
  app.register(cors, {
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

    request.log.error({ err: error }, 'Unhandled request error');
    reply.status(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    });
  });

  app.get('/health', async () => ({
    status: 'ok',
    env: config.appEnv,
    serverTime: new Date().toISOString(),
  }));

  let authVerifier = options.authVerifier;
  let adminUserService = options.adminUserService;

  if (
    (!authVerifier || !adminUserService) &&
    config.supabaseUrl &&
    config.supabaseServiceRoleKey
  ) {
    const clients = createSupabaseAdminClients(
      config.supabaseUrl,
      config.supabaseServiceRoleKey,
    );
    authVerifier = authVerifier ?? clients.authVerifier;
    adminUserService = adminUserService ?? clients.adminUserService;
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

  return app;
}
