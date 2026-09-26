import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Private (unlisted) product link.
 *
 * A product that is `accepted_admin` but hidden from the marketplace
 * (`availability = false`) has no public `/product/<slug>` page. Admins and the
 * merchants attached to it still need to look at it, so they get
 *
 *     /p/<token>/<slug>
 *
 * The slug stays in the URL so the link is readable; the token is the short,
 * unguessable part.
 *
 * TOKEN = `<merchantId in base36>` + `<8 chars of HMAC>` — e.g. `0aB3dE9x`,
 * `1kQ7zLm2Pw`. The HMAC covers BOTH the merchant id AND the slug, so:
 *   • the merchant id is readable but cannot be changed (that would need a new
 *     signature), and
 *   • a token cannot be moved onto another product's slug.
 * 8 base64url chars = 48 bits: enough that guessing is not a strategy for a
 * link that only opens an already-approved product's info page.
 *
 * `merchantId` selects WHOSE Services SKUs the page shows. `0` = an admin link:
 * platform view, no merchant's stock.
 *
 * Access model is capability-URL: anyone holding the link can open it. It is
 * private because it is unlisted (noindex, no sitemap/search) and unguessable.
 * Rotating `PRIVATE_LINK_SECRET` revokes every link at once.
 */

const SIG_BYTES = 6; // → exactly 8 base64url chars, no padding
const SIG_CHARS = 8;
const VERSION = 'pv2:';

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

function sign(merchantId: string, slug: string, key: string): string {
  return createHmac('sha256', key)
    .update(`${VERSION}${merchantId}:${slug}`)
    .digest()
    .subarray(0, SIG_BYTES)
    .toString('base64url');
}

/** Returns null when `PRIVATE_LINK_SECRET` is missing/short (fail closed). */
export function mintPrivateLinkToken(claims: PrivateLinkClaims): string | null {
  const key = secret();
  if (!key || !/^\d{1,20}$/.test(claims.merchantId)) return null;
  return (
    BigInt(claims.merchantId).toString(36) +
    sign(claims.merchantId, claims.slug, key)
  );
}

/**
 * Null for anything malformed, tampered, minted for another slug, or minted
 * under another secret.
 */
export function verifyPrivateLinkToken(
  token: string,
  slug: string,
): PrivateLinkClaims | null {
  const key = secret();
  if (!key || slug === '' || slug.length > 255) return null;
  if (token.length <= SIG_CHARS || token.length > SIG_CHARS + 14) return null;

  const idPart = token.slice(0, token.length - SIG_CHARS);
  const sigPart = token.slice(-SIG_CHARS);
  if (!/^[0-9a-z]+$/.test(idPart)) return null;

  let merchantId: string;
  try {
    merchantId = [...idPart].reduce(
      (n, c) => n * 36n + BigInt(parseInt(c, 36)),
      0n,
    ).toString();
  } catch {
    return null;
  }

  const given = Buffer.from(sigPart, 'base64url');
  const expected = Buffer.from(sign(merchantId, slug, key), 'base64url');
  if (given.length !== SIG_BYTES || !timingSafeEqual(given, expected)) {
    return null;
  }
  return { merchantId, slug };
}
