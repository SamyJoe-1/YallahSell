import { BlockList, isIP } from 'node:net';

/**
 * Who is really on the other end of a request.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY `CF-Connecting-IP` IS NOT TRUSTED BLINDLY
 * ═════════════════════════════════════════════════════════════════════════════
 * Cloudflare sets `CF-Connecting-IP` to the visitor's address and overwrites
 * any value a client sent — but ONLY on requests that actually pass through
 * Cloudflare. A request that reaches the origin directly (the VPS IP leaked,
 * the store-domain "free mode" where a seller's domain points straight at our
 * nginx, a misconfigured firewall) carries whatever header the attacker typed.
 * Trusting it there lets one machine become a new "IP" on every request and
 * walk straight through every per-IP limiter (orders, leads, login, uploads).
 *
 * So the header is honoured only when the edge peer — `req.ip`, which with
 * `trust proxy = 1` is the address our own nginx saw — is inside Cloudflare's
 * published ranges. Anyone else is identified by the edge peer itself, which
 * they cannot forge (it is a TCP source address).
 *
 * Ranges: https://www.cloudflare.com/ips/ (they change very rarely). Extra
 * ranges can be added without a deploy via `CLOUDFLARE_IPS` (comma-separated
 * CIDRs) — e.g. if Cloudflare publishes a new block.
 */

const CF_V4 = [
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
];
const CF_V6 = [
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
];

let memo: BlockList | null = null;
function cloudflare(): BlockList {
  if (memo) return memo;
  const list = new BlockList();
  const extra = (process.env.CLOUDFLARE_IPS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const cidr of [...CF_V4, ...CF_V6, ...extra]) {
    const [addr, bits] = cidr.split('/');
    const family = isIP(addr);
    if (!family || !bits) continue;
    list.addSubnet(addr, Number(bits), family === 6 ? 'ipv6' : 'ipv4');
  }
  memo = list;
  return list;
}

/** `::ffff:1.2.3.4` → `1.2.3.4`; anything that is not an IP → null. */
export function normaliseIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let ip = raw.trim();
  if (ip.startsWith('::ffff:') && isIP(ip.slice(7)) === 4) ip = ip.slice(7);
  return isIP(ip) ? ip : null;
}

export function isCloudflareIp(raw: string | null | undefined): boolean {
  const ip = normaliseIp(raw);
  if (!ip) return false;
  return cloudflare().check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
}

/**
 * The visitor's IP: `CF-Connecting-IP` when the edge peer is Cloudflare,
 * otherwise the edge peer. Undefined only when the socket has no address.
 */
export function clientIp(req: {
  ip?: string;
  headers: Record<string, unknown>;
  socket?: { remoteAddress?: string };
}): string | undefined {
  const edge = normaliseIp(req.ip ?? req.socket?.remoteAddress);
  if (edge && isCloudflareIp(edge)) {
    const cf = req.headers['cf-connecting-ip'];
    const viaCf = normaliseIp(typeof cf === 'string' ? cf : null);
    if (viaCf) return viaCf;
  }
  return edge ?? undefined;
}

/**
 * 104 — the visitor's country (ISO alpha-2, upper case) from Cloudflare's
 * `CF-IPCountry`, trusted under the SAME rule as `clientIp`: only when the edge
 * peer is a Cloudflare address. Null when unknown (`XX`), Tor (`T1`), or the
 * request did not come through Cloudflare — callers treat null as "cannot
 * tell" and do not lock anyone out on it.
 */
export function clientCountry(req: {
  ip?: string;
  headers: Record<string, unknown>;
  socket?: { remoteAddress?: string };
}): string | null {
  const edge = normaliseIp(req.ip ?? req.socket?.remoteAddress);
  if (!edge || !isCloudflareIp(edge)) return null;
  const raw = req.headers['cf-ipcountry'];
  const c = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return /^[A-Z]{2}$/.test(c) && c !== 'XX' && c !== 'T1' ? c : null;
}
