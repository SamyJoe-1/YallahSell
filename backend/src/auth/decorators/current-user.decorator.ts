import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { AuthContextUser } from '../auth.types';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthContextUser => {
    const req = GqlExecutionContext.create(context).getContext().req;
    return req.user as AuthContextUser;
  },
);

/**
 * Pulls client IP + user-agent off the request for session/audit logging and
 * per-IP rate limiting.
 *
 * IP comes from `req.ip`, which Express derives correctly from the trusted proxy
 * hop (`app.set('trust proxy', 1)` in main.ts). It must NOT be read from the raw
 * `X-Forwarded-For` header here — that value is client-controlled and spoofable,
 * and trusting its first entry is exactly how a per-IP limit or an audit trail
 * gets bypassed. `req.ip` already accounts for the header safely.
 */
export function requestMeta(req: {
  ip?: string;
  headers: Record<string, unknown>;
  socket?: { remoteAddress?: string };
}): { ip?: string; userAgent?: string } {
  const ip = req.ip ?? req.socket?.remoteAddress;
  const ua = req.headers['user-agent'];
  return { ip, userAgent: typeof ua === 'string' ? ua : undefined };
}
