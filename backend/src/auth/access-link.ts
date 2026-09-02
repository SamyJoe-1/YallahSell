import { createHash, randomBytes } from 'node:crypto';

/**
 * "Access Link" primitives, shared by the two halves that never live in the
 * same service: minting (AdminCrudService — it holds the rank guard) and
 * redeeming (AuthService — it holds the session machinery).
 *
 * Pure on purpose, the same way `product-status.ts` is: no DB, no Redis, no
 * Nest. One definition of the token shape, the hash, the Redis key and the URL
 * so the mint and the redeem cannot drift.
 */

/** 5 minutes. Copy it and use it now — anything older is dead. */
export const ACCESS_LINK_TTL_SEC = 300;

/** 32 random bytes, hex. Opaque; the raw value is returned once and never stored. */
export function newAccessToken(): string {
  return randomBytes(32).toString('hex');
}

/**
 * sha-256 hex of the raw token — what `access_links.token_hash` stores and what
 * the redeem lookup keys on. Same rule as `user_sessions.refresh_token_hash`
 * and `otp_codes.code_hash`: the raw secret never touches the database.
 */
export function hashAccessToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

/** Redis fast-path key. The DB row is the audit record; this is the guard. */
export function accessLinkRedisKey(rawToken: string): string {
  return `access:link:${hashAccessToken(rawToken)}`;
}

/** The clipboard URL. `base` is the dashboard origin (frontendOrigins[0]). */
export function buildAccessLinkUrl(base: string, rawToken: string): string {
  return new URL(`/access/${rawToken}`, base).toString();
}

/** What the Redis key carries — enough to redeem without re-reading the row first. */
export interface AccessLinkTicket {
  linkId: string;
  targetUserId: string;
  createdBy: string;
}
