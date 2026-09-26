import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Private (unlisted) product link token.
 *
 * A product that is `accepted_admin` but hidden from the marketplace
 * (`availability = false`) has no public `/product/<slug>` page. Admins and the
 * merchants attached to it still need to look at it as a buyer would, so they
 * get `/p/<token>` instead: the same page, served from an address that cannot
 * be guessed from the slug.
 *
 * TOKEN = `base64url("<merchantId>:<slug>")` + "." + `base64url(hmac)[0..22]`
 *
 * • The payload is readable on purpose (stateless — no table, no lookup, nothing
 *   to invalidate). The HMAC is what makes it unforgeable: knowing a slug and a
 *   merchant id is NOT enough to build a valid link, which is the whole
 *   difference between this and a merely "encoded" slug.
 * • `merchantId` selects WHOSE Services SKUs the page shows. `0` = an admin
 *   link: platform view, no merchant's stock.
 * • Access model is capability-URL: anyone holding it can open it. It is
 *   private because it is unlisted (noindex, not in sitemap/search) and
 *   unguessable, not because it is authenticated.
 * • Rotating `PRIVATE_LINK_SECRET` revokes every link at once.
 */

const SIG_BYTES = 16;
const VERSION = 'pv1:';

export interface PrivateLinkClaims {
  /** `0` for an admin link. Decimal string — user ids are BIGINT. */
  merchantId: string;
  slug: string;
}

function secret(): string | null {
  const s = process.env.PRIVATE_LINK_SECRET ?? '';
  // Never fall back to a built-in value: a default secret is a published one.
  return s.length >= 32 ? s : null;
}

function sign(payload: string, key: string): Buffer {
  return createHmac('sha256', key)
    .update(VERSION + payload)
    .digest()
    .subarray(0, SIG_BYTES);
}

/** Returns null when `PRIVATE_LINK_SECRET` is missing/short (fail closed). */
export function mintPrivateLinkToken(claims: PrivateLinkClaims): string | null {
  const key = secret();
  if (!key) return null;
  const payload = Buffer.from(
    `${claims.merchantId}:${claims.slug}`,
    'utf8',
  ).toString('base64url');
  return `${payload}.${sign(payload, key).toString('base64url')}`;
}

/** Null for anything malformed, tampered, or minted under another secret. */
export function verifyPrivateLinkToken(token: string): PrivateLinkClaims | null {
  const key = secret();
  if (!key || token.length > 512) return null;

  const dot = token.indexOf('.');
  if (dot <= 0 || dot !== token.lastIndexOf('.')) return null;
  const payload = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1), 'base64url');
  if (given.length !== SIG_BYTES) return null;

  const expected = sign(payload, key);
  if (!timingSafeEqual(given, expected)) return null;

  const decoded = Buffer.from(payload, 'base64url').toString('utf8');
  const sep = decoded.indexOf(':');
  if (sep <= 0) return null;
  const merchantId = decoded.slice(0, sep);
  const slug = decoded.slice(sep + 1);
  if (!/^\d{1,20}$/.test(merchantId) || slug === '') return null;
  return { merchantId, slug };
}
