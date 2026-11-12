import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { AbuseService } from './abuse.service';
import { clientIp } from './client-ip';
import { ApiError, Errors } from './errors';
import { RedisUnavailableError } from './redis.service';

const MAX_URL = 2_048;
const BULK_POST_PATHS: ReadonlySet<string> = new Set(['/v1/orders/bulk/import', '/v1/orders/bulk/find']);

export const reqIp = (req: Request): string =>
  (req as Request & { clientIp?: string }).clientIp ?? 'unknown';

/**
 * First thing every request meets — before routing, before auth, before any
 * body is read. Costs one Redis GET for a banned IP, two for everyone else.
 *
 *   1. security headers on every response
 *   2. method allow-list (this API is read-only: GET/HEAD; OPTIONS answered bare)
 *   3. URL length cap
 *   4. banned IP → generic 429, nothing else evaluated
 *   5. per-IP flood ceiling (valid or not) → ban
 *
 * It never reaches MySQL, the backend, or anything slower than Redis. Redis
 * down ⇒ 503 (fail closed).
 */
export function edgeMiddleware(abuse: AbuseService, trustCloudflare: boolean) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const docs = req.path === '/docs' || req.path.startsWith('/docs/') || req.path === '/docs-json';
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (!docs) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    }

    const ip = clientIp(req, trustCloudflare);
    (req as Request & { clientIp?: string }).clientIp = ip;

    try {
      if (await abuse.isBanned(ip)) throw Errors.tryLater();
      if (await abuse.flooded(ip)) throw Errors.tryLater();

      if (req.method === 'OPTIONS') {
        // No CORS grant: this is a server-to-server API, a browser must not call it.
        res.status(204).end();
        return;
      }
      // The ONLY two writes this API has. Everything else stays read-only, and the
      // body is not touched here — JsonBodyInterceptor reads it after the key,
      // the permission and the quota have all passed.
      const bulkPost = req.method === 'POST' && BULK_POST_PATHS.has(req.path);
      if (req.method !== 'GET' && req.method !== 'HEAD' && !bulkPost) {
        await abuse.fail(ip);
        throw Errors.method();
      }
      if (req.originalUrl.length > MAX_URL) {
        await abuse.fail(ip);
        throw Errors.uriTooLong();
      }
      next();
    } catch (e) {
      if (e instanceof ApiError) {
        res.status(e.getStatus()).json({ ...(e.getResponse() as object), traceId: randomUUID() });
        return;
      }
      if (e instanceof RedisUnavailableError) {
        const u = Errors.unavailable();
        res.status(503).json({ ...(u.getResponse() as object), traceId: randomUUID() });
        return;
      }
      next(e);
    }
  };
}
