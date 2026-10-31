import { isIP } from 'node:net';
import type { Request } from 'express';

/**
 * The caller's IP, as a string safe to embed in a Redis key (only valid
 * IPv4/IPv6 text, ≤45 chars) — anything else collapses to 'unknown', which then
 * shares one bucket: junk can never mint unlimited fresh counters.
 *
 * `req.ip` already honours the `trust proxy` hop count set in main.ts.
 * `CF-Connecting-IP` is believed ONLY when TRUST_CLOUDFLARE=true (origin locked
 * to Cloudflare); otherwise any client could forge it to dodge a ban.
 */
export function clientIp(req: Request, trustCloudflare: boolean): string {
  const cf = trustCloudflare ? req.headers['cf-connecting-ip'] : undefined;
  const raw = typeof cf === 'string' ? cf.trim() : (req.ip ?? req.socket.remoteAddress ?? '');
  const ip = raw.startsWith('::ffff:') ? raw.slice(7) : raw;
  return isIP(ip) ? ip.toLowerCase() : 'unknown';
}
