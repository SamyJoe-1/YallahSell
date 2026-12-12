"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SecretBoxError = void 0;
exports.secretBoxReady = secretBoxReady;
exports.seal = seal;
exports.open = open;
exports.openOrNull = openOrNull;
exports.deriveSecret = deriveSecret;
const node_crypto_1 = require("node:crypto");
const VERSION = 1;
const IV_LEN = 12;
const TAG_LEN = 16;
const KEY_LEN = 32;
class SecretBoxError extends Error {
}
exports.SecretBoxError = SecretBoxError;
function masterKey() {
    const raw = process.env.SECRETS_KEY;
    if (!raw) {
        throw new SecretBoxError('SECRETS_KEY is not set — integration credentials cannot be encrypted. ' +
            'Generate one with: openssl rand -base64 32');
    }
    const key = Buffer.from(raw, 'base64');
    if (key.length !== KEY_LEN) {
        throw new SecretBoxError(`SECRETS_KEY must decode to ${KEY_LEN} bytes (got ${key.length}). ` +
            'Generate one with: openssl rand -base64 32');
    }
    return key;
}
function secretBoxReady() {
    try {
        masterKey();
        return true;
    }
    catch {
        return false;
    }
}
function seal(plaintext) {
    const iv = (0, node_crypto_1.randomBytes)(IV_LEN);
    const cipher = (0, node_crypto_1.createCipheriv)('aes-256-gcm', masterKey(), iv);
    const body = Buffer.concat([
        cipher.update(plaintext, 'utf8'),
        cipher.final(),
    ]);
    return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), body]);
}
function open(sealed) {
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
    const decipher = (0, node_crypto_1.createDecipheriv)('aes-256-gcm', masterKey(), iv);
    decipher.setAuthTag(tag);
    try {
        return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
    }
    catch {
        throw new SecretBoxError('Stored credential could not be decrypted — wrong SECRETS_KEY, or the value was altered.');
    }
}
function openOrNull(sealed) {
    try {
        return open(sealed);
    }
    catch {
        return null;
    }
}
function deriveSecret(label) {
    return (0, node_crypto_1.createHmac)('sha256', masterKey()).update(label).digest('hex');
}
//# sourceMappingURL=secret-box.js.map