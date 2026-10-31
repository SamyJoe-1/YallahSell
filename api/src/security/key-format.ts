import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Mirror of backend/src/api-access/api-access.keys.ts — keep in step.
 *
 *   ysk_<40 hex random>_<8 hex checksum>
 *
 * `isWellFormed` + `checksumValid` let the gateway turn away malformed and
 * forged keys with ZERO I/O: no Redis, no MySQL, no backend call. Only a key
 * that passes both costs a (cached) lookup.
 */
export const KEY_RE = /^ysk_[0-9a-f]{40}_[0-9a-f]{8}$/;

export const hashKey = (key: string): string => createHash('sha256').update(key).digest('hex');

export function checksumValid(key: string, secret: string): boolean {
  if (!KEY_RE.test(key)) return false;
  const body = key.slice(4, 44);
  const want = Buffer.from(createHmac('sha256', secret).update(body).digest('hex').slice(0, 8));
  const given = Buffer.from(key.slice(45));
  return given.length === want.length && timingSafeEqual(given, want);
}
