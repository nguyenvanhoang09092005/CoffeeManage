import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import Fastify, { type FastifyInstance } from 'fastify';
import type { ApiEnv } from './config/env.js';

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
}

export function buildApp(config: ApiEnv, options: BuildAppOptions = {}): FastifyInstance {
  const enableLogger = options.logger ?? true;

  const app = Fastify({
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

  return app;
}
