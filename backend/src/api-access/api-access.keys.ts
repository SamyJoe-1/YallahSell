import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * API-key format, shared by construction with `api/src/security/key-format.ts`
 * (the gateway keeps its own copy so it can reject forged keys with NO I/O —
 * keep the two in step).
 *
 *   ysk_<40 hex random>_<8 hex checksum>
 *
 * The checksum is the first 8 hex chars of HMAC-SHA256(API_KEY_SECRET, body).
 * It is not a security boundary on its own (the 160-bit random body is) — it
 * exists so a guesser who cannot compute it is turned away by the gateway
 * without a Redis or MySQL lookup, which is what keeps junk traffic cheap.
 */
export const KEY_RE = /^ysk_[0-9a-f]{40}_[0-9a-f]{8}$/;

const checksum = (body: string, secret: string): string =>
  createHmac('sha256', secret).update(body).digest('hex').slice(0, 8);

export function generateKey(secret: string): string {
  const body = randomBytes(20).toString('hex');
  return `ysk_${body}_${checksum(body, secret)}`;
}

export function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

export function checksumValid(key: string, secret: string): boolean {
  if (!KEY_RE.test(key)) return false;
  const body = key.slice(4, 44);
  const given = Buffer.from(key.slice(45), 'utf8');
  const want = Buffer.from(checksum(body, secret), 'utf8');
  return given.length === want.length && timingSafeEqual(given, want);
}

/** Constant-time string compare for shared secrets. */
export function safeEqual(a: string, b: string): boolean {
  const x = createHash('sha256').update(a).digest();
  const y = createHash('sha256').update(b).digest();
  return timingSafeEqual(x, y);
}
