import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { AuthContextUser } from '../auth.types';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthContextUser => {
    const req = GqlExecutionContext.create(context).getContext().req;
    return req.user as AuthContextUser;
  },
);

/** Pulls client IP + user-agent off the request for session/audit logging. */
export function requestMeta(req: {
  ip?: string;
  headers: Record<string, unknown>;
  socket?: { remoteAddress?: string };
}): { ip?: string; userAgent?: string } {
  const fwd = req.headers['x-forwarded-for'];
  const ip =
    (typeof fwd === 'string' ? fwd.split(',')[0].trim() : undefined) ??
    req.ip ??
    req.socket?.remoteAddress;
  const ua = req.headers['user-agent'];
  return { ip, userAgent: typeof ua === 'string' ? ua : undefined };
}
