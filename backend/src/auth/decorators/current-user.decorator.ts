import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { AuthContextUser } from '../auth.types';
import { clientCountry, clientIp } from '../../common/net/client-ip';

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
 * Fix: prefer Cloudflare's `CF-Connecting-IP` header — but ONLY when the edge
 * peer is a Cloudflare address (see `clientIp`). A request that reaches the
 * origin directly is identified by its TCP peer, so a forged header cannot
 * mint a fresh "IP" per request and walk through the per-IP limiters.
 */
export function requestMeta(req: {
  ip?: string;
  headers: Record<string, unknown>;
  socket?: { remoteAddress?: string };
}): { ip?: string; userAgent?: string; country: string | null } {
  const ip = clientIp(req);
  const ua = req.headers['user-agent'];
  return {
    ip,
    userAgent: typeof ua === 'string' ? ua : undefined,
    country: clientCountry(req),
  };
}
