import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

/**
 * Authenticated encryption for credentials we hold on someone else's behalf.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT THIS IS FOR, AND WHAT IT IS NOT FOR
 * ─────────────────────────────────────────────────────────────────────────────
 * FOR: third-party secrets we must be able to READ BACK to use — a Shopify
 * Admin API token, a Google OAuth refresh token, a webhook signing secret. We
 * have to send these to the third party, so a one-way hash is not an option.
 *
 * NOT FOR: anything we only need to COMPARE. Passwords are hashed (argon2), and
 * the webhook token is stored as a SHA-256 digest, because a value that is only
 * ever checked should not be recoverable from the database at all. Reaching for
 * this class where a hash would do turns a compromise-resistant column into a
 * decryptable one.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * AES-256-GCM, AND WHY THE AUTH TAG MATTERS HERE
 * ─────────────────────────────────────────────────────────────────────────────
 * GCM is AEAD: decryption FAILS on tampered ciphertext rather than returning
 * plausible garbage. With CBC — the usual default — an attacker with write
 * access to the database can flip bits in the ciphertext and the application
 * decrypts something it never stored, with no error. Here the payload is an
 * access token that gets sent to Shopify; silently decrypting to attacker-chosen
 * bytes is a request forgery primitive. The tag makes that a thrown exception.
 *
 * Wire format, one buffer, no delimiters to get wrong:
 *
 *     [ version:1 ][ iv:12 ][ authTag:16 ][ ciphertext:n ]
 *
 * The leading version byte is what makes key rotation possible later without a
 * flag day: a future v2 can use a different KDF or cipher and both formats stay
 * readable, because every stored value says which one it is. Omitting it is the
 * mistake that turns rotation into "decrypt the whole table during a
 * maintenance window".
 *
 * A 12-byte IV is the GCM-native size (96 bits) — anything else forces an extra
 * GHASH pass, and reusing one with the same key is the single catastrophic
 * failure mode of the construction. It comes from `randomBytes` per call and is
 * never derived from the plaintext.
 */

const VERSION = 1;
const IV_LEN = 12;
const TAG_LEN = 16;
const KEY_LEN = 32;

/** Thrown for every failure mode — never carries the plaintext or the key. */
export class SecretBoxError extends Error {}

/**
 * Read the master key from the environment.
 *
 * Resolved PER CALL rather than cached at import time, so a process that boots
 * before its secrets are injected fails on first use with this message instead
 * of at import with a stack trace from a module nobody was looking at.
 *
 * NO DEVELOPMENT DEFAULT, deliberately. Every other config value in this
 * codebase falls back to something sensible; a hardcoded fallback key would mean
 * an environment that forgot to set it encrypts every merchant's Google refresh
 * token under a value that is in the git history. Failing loudly is the only
 * safe behaviour, and the failure happens the first time anyone saves an
 * integration — not in production six months later.
 */
function masterKey(): Buffer {
  const raw = process.env.SECRETS_KEY;
  if (!raw) {
    throw new SecretBoxError(
      'SECRETS_KEY is not set — integration credentials cannot be encrypted. ' +
        'Generate one with: openssl rand -base64 32',
    );
  }
  const key = Buffer.from(raw, 'base64');
  if (key.length !== KEY_LEN) {
    throw new SecretBoxError(
      `SECRETS_KEY must decode to ${KEY_LEN} bytes (got ${key.length}). ` +
        'Generate one with: openssl rand -base64 32',
    );
  }
  return key;
}

/** True when a key is configured and usable — for the health check and the UI. */
export function secretBoxReady(): boolean {
  try {
    masterKey();
    return true;
  } catch {
    return false;
  }
}

/** Seal a UTF-8 secret. Returns the buffer to store in a VARBINARY column. */
export function seal(plaintext: string): Buffer {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv('aes-256-gcm', masterKey(), iv);
  const body = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), body]);
}

/**
 * Open a sealed buffer. Throws on a wrong key, a truncated row, or ANY
 * tampering — there is no "best effort" mode, because a credential that
 * decrypted incorrectly is worse than one that failed to decrypt.
 */
export function open(sealed: Buffer | Uint8Array | null | undefined): string {
  if (!sealed || sealed.length === 0) {
    throw new SecretBoxError('No sealed value to open.');
  }
  const buf = Buffer.isBuffer(sealed) ? sealed : Buffer.from(sealed);
  if (buf.length < 1 + IV_LEN + TAG_LEN) {
    throw new SecretBoxError('Sealed value is truncated.');
  }
  if (buf[0] !== VERSION) {
    throw new SecretBoxError(`Unsupported sealed-value version ${buf[0]}.`);
  }

  const iv = buf.subarray(1, 1 + IV_LEN);
  const tag = buf.subarray(1 + IV_LEN, 1 + IV_LEN + TAG_LEN);
  const body = buf.subarray(1 + IV_LEN + TAG_LEN);

  const decipher = createDecipheriv('aes-256-gcm', masterKey(), iv);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(body), decipher.final()]).toString(
      'utf8',
    );
  } catch {
    // `final()` throws when the tag does not verify. The original message names
    // the cipher and helps nobody but an attacker probing for oracle behaviour.
    throw new SecretBoxError(
      'Stored credential could not be decrypted — wrong SECRETS_KEY, or the value was altered.',
    );
  }
}

/**
 * Open, but return null instead of throwing.
 *
 * ONLY for display paths — "is a token configured?", rendering a masked hint.
 * Never for the path that actually uses the credential: swallowing the error
 * there converts "this token is corrupt" into "this token is absent", and the
 * caller then takes the unauthenticated branch as though the merchant had never
 * connected.
 */
export function openOrNull(
  sealed: Buffer | Uint8Array | null | undefined,
): string | null {
  try {
    return open(sealed);
  } catch {
    return null;
  }
}

/**
 * A stable secret DERIVED from the master key + a label (HKDF-style via HMAC).
 * Nothing is stored: the same label always yields the same value, so we can
 * sign with it and show it to the owner, while the database never holds it.
 */
export function deriveSecret(label: string): string {
  return createHmac('sha256', masterKey()).update(label).digest('hex');
}
