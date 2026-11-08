import { createHmac, timingSafeEqual } from 'node:crypto';
import { lookup as dnsLookup } from 'node:dns';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';

/**
 * Outbound calls to a URL somebody else controls (a merchant's store API).
 *
 * The same three rules Stripe / Shopify / GitHub apply to webhook endpoints:
 *  1. HTTPS ONLY — credentials in request headers must never cross the
 *     internet in clear text.
 *  2. NO INTERNAL TARGETS (SSRF) — the address is checked at CONNECT time, in
 *     the socket's own DNS lookup, so there is no gap between "validated" and
 *     "used" for a rebinding DNS record to slip through. Every resolved address
 *     must be public; one private answer rejects the host.
 *  3. NO REDIRECTS followed — a 3xx is returned as-is, so a credential never
 *     follows a Location header to another host.
 */

const BLOCKED = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) BLOCKED.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
  ['2001:db8::', 32],
] as const) BLOCKED.addSubnet(net, bits, 'ipv6');

export class OutboundBlockedError extends Error {}

/** True for loopback / private / link-local / reserved / multicast addresses. */
export function isBlockedIp(ip: string): boolean {
  const v4mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  const addr = v4mapped ? v4mapped[1] : ip;
  const fam = isIP(addr);
  if (!fam) return true; // not an IP at all → refuse
  return BLOCKED.check(addr, fam === 4 ? 'ipv4' : 'ipv6');
}

/**
 * Cheap, DNS-free validation for save time. Throws with a friendly message.
 * (The authoritative check is still the connect-time one in `safeRequest`.)
 */
export function assertPublicHttpsUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new OutboundBlockedError('Enter a valid URL, e.g. https://api.example.com');
  }
  if (u.protocol !== 'https:') throw new OutboundBlockedError('URL must start with https:// (plain http is not allowed).');
  if (u.username || u.password) throw new OutboundBlockedError('Do not put credentials in the URL; use the credentials section.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const lower = host.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.localhost') || lower.endsWith('.internal') || lower.endsWith('.local'))
    throw new OutboundBlockedError('Internal addresses are not allowed.');
  if (isIP(host) && isBlockedIp(host)) throw new OutboundBlockedError('Internal addresses are not allowed.');
  return u;
}

export interface OutboundResponse {
  status: number;
  /** Up to `maxBytes` of the body decoded as UTF-8. */
  text: string;
  /** The same bytes, raw — for binary callers (image headers). */
  buffer: Buffer;
}

/** The DNS lookup the socket uses: resolves, then refuses any non-public answer. */
export function guardedLookup(
  hostname: string,
  options: unknown,
  cb: (err: Error | null, address?: string | Array<{ address: string; family: number }>, family?: number) => void,
): void {
  const all = typeof options === 'object' && options !== null && (options as { all?: boolean }).all === true;
  dnsLookup(hostname, { all: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!addrs.length || addrs.some((a) => isBlockedIp(a.address)))
      return cb(new OutboundBlockedError('That host resolves to an internal address.'));
    if (all) return cb(null, addrs);
    cb(null, addrs[0].address, addrs[0].family);
  });
}

export function safeRequest(
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal; maxBytes?: number },
): Promise<OutboundResponse> {
  return new Promise((resolve, reject) => {
    let u: URL;
    try {
      u = assertPublicHttpsUrl(url);
    } catch (e) {
      return reject(e);
    }
    const max = init.maxBytes ?? 2000;
    const req = httpsRequest(
      u,
      {
        method: init.method,
        headers: { ...init.headers, 'Content-Length': String(Buffer.byteLength(init.body)) },
        lookup: guardedLookup as never,
        signal: init.signal,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        let done = false;
        const finish = (): void => {
          if (done) return;
          done = true;
          const buffer = Buffer.concat(chunks).subarray(0, max);
          resolve({ status: res.statusCode ?? 0, text: buffer.toString('utf8'), buffer });
        };
        res.on('data', (c: Buffer) => {
          chunks.push(c);
          size += c.length;
          // Enough read: stop pulling the rest (a server may ignore Range / send GBs).
          if (size >= max) {
            finish();
            res.destroy();
          }
        });
        res.on('end', finish);
        res.on('close', finish);
        res.on('error', (e) => (done ? undefined : reject(e)));
      },
    );
    req.on('error', reject);
    req.end(init.body);
  });
}

/* ── Request signing (Stripe-style: HMAC-SHA256 over `timestamp.body`) ───────── */

export const SIGNATURE_HEADER = 'X-Yallahsell-Signature';
export const TIMESTAMP_HEADER = 'X-Yallahsell-Timestamp';

export function signBody(secret: string, timestamp: string, body: string): string {
  return 'v1=' + createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

/** What a receiver does: recompute, compare in constant time, reject stale timestamps. */
export function verifySignature(
  secret: string,
  timestamp: string,
  body: string,
  signature: string,
  nowMs = Date.now(),
  toleranceSec = 300,
): boolean {
  const age = Math.abs(nowMs / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > toleranceSec) return false;
  const a = Buffer.from(signBody(secret, timestamp, body));
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}
