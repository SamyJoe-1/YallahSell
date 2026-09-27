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
 * Traffic actually flows client → Cloudflare → nginx → app, TWO proxy hops,
 * but `app.set('trust proxy', 1)` in main.ts only trusts one — so `req.ip`
 * resolved to Cloudflare's OWN edge IP (e.g. 162.159.122.45) instead of the
 * visitor's, poisoning every "new sign-in" notification and quietly widening
 * the per-IP rate limiters (they all keyed off this same value).
 *
 * Fix: prefer Cloudflare's `CF-Connecting-IP` header, which Cloudflare sets to
 * the true client IP and strips/overwrites if a client tries to spoof it — so
 * it's trustworthy as long as the origin is only reachable through Cloudflare
 * (it is; nginx is not exposed directly). Falls back to `req.ip` for any
 * request that didn't come through Cloudflare (local dev, health checks).
 */
export function requestMeta(req: {
  ip?: string;
  headers: Record<string, unknown>;
  socket?: { remoteAddress?: string };
}): { ip?: string; userAgent?: string } {
  const cfIp = req.headers['cf-connecting-ip'];
  const ip =
    (typeof cfIp === 'string' ? cfIp : undefined) ??
    req.ip ??
    req.socket?.remoteAddress;
  const ua = req.headers['user-agent'];
  return { ip, userAgent: typeof ua === 'string' ? ua : undefined };
}
