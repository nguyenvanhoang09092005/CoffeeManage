import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthActor, AuthVerifier } from '../services/admin-users.js';
import {
  MENU_IMAGE_ALLOWED_FORMATS,
  MENU_IMAGE_MAX_FILE_SIZE_BYTES,
  signCloudinaryMenuUpload,
  type CloudinaryConfig,
} from '../services/cloudinary.js';

const SignUploadBodySchema = z
  .object({
    file_size: z.number().int().min(1).max(MENU_IMAGE_MAX_FILE_SIZE_BYTES),
    format: z.enum(MENU_IMAGE_ALLOWED_FORMATS),
    branch_id: z.guid().optional(),
  })
  .strict();

export interface MediaRouteDeps {
  authVerifier: AuthVerifier;
  cloudinaryConfig: CloudinaryConfig | null;
  rateLimitMax: number;
}

function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match?.[1]?.trim() || null;
}

export function registerMediaRoutes(app: FastifyInstance, deps: MediaRouteDeps): void {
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
        event: 'media_auth_denied',
        statusCode,
        code,
        method: request.method,
        url: request.url,
        actorId: actor?.id ?? null,
        actorRole: actor?.role ?? null,
      },
      'Media access denied',
    );
    reply.status(statusCode).send({
      error: { code, message },
    });
  }

  async function requireManagerUp(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      denyAuth(request, reply, 401, 'UNAUTHORIZED', 'Authentication required');
      return;
    }

    const actor = await deps.authVerifier.verifyBearerToken(token);
    if (!actor) {
      denyAuth(request, reply, 401, 'UNAUTHORIZED', 'Invalid or expired token');
      return;
    }

    if (!actor.isActive) {
      denyAuth(request, reply, 403, 'ACCOUNT_INACTIVE', 'Account is deactivated', actor);
      return;
    }

    if (actor.role !== 'manager' && actor.role !== 'admin') {
      denyAuth(request, reply, 403, 'FORBIDDEN', 'Manager or admin privileges required', actor);
      return;
    }

    actorMap.set(request, actor);
  }

  app.post(
    '/media/cloudinary-signature',
    {
      config: {
        rateLimit: {
          max: deps.rateLimitMax,
          timeWindow: '1 minute',
        },
      },
      preHandler: requireManagerUp,
    },
    async (request, reply) => {
      const actor = actorMap.get(request);
      if (!actor) {
        return reply.status(401).send({
          error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
        });
      }

      if (!deps.cloudinaryConfig) {
        return reply.status(503).send({
          error: {
            code: 'MEDIA_NOT_CONFIGURED',
            message: 'Cloudinary upload service is not configured',
          },
        });
      }

      const parsed = SignUploadBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid upload request payload',
          },
        });
      }

      const requestedBranch = parsed.data.branch_id;
      let targetBranchId: string | null = null;

      if (actor.role === 'admin') {
        targetBranchId = requestedBranch ?? actor.branchId;
      } else {
        if (requestedBranch && requestedBranch !== actor.branchId) {
          denyAuth(
            request,
            reply,
            403,
            'FORBIDDEN',
            'Managers can only upload menu images for their own branch',
            actor,
          );
          return;
        }
        targetBranchId = actor.branchId;
      }

      if (!targetBranchId) {
        return reply.status(400).send({
          error: {
            code: 'BRANCH_REQUIRED',
            message: 'Target branch is required for menu image upload',
          },
        });
      }

      const signed = signCloudinaryMenuUpload(deps.cloudinaryConfig, targetBranchId);
      return reply.status(200).send(signed);
    },
  );
}
