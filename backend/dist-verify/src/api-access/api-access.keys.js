"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.KEY_RE = void 0;
exports.generateKey = generateKey;
exports.hashKey = hashKey;
exports.checksumValid = checksumValid;
exports.safeEqual = safeEqual;
const node_crypto_1 = require("node:crypto");
exports.KEY_RE = /^ysk_[0-9a-f]{40}_[0-9a-f]{8}$/;
const checksum = (body, secret) => (0, node_crypto_1.createHmac)('sha256', secret).update(body).digest('hex').slice(0, 8);
function generateKey(secret) {
    const body = (0, node_crypto_1.randomBytes)(20).toString('hex');
    return `ysk_${body}_${checksum(body, secret)}`;
}
function hashKey(key) {
    return (0, node_crypto_1.createHash)('sha256').update(key).digest('hex');
}
function checksumValid(key, secret) {
    if (!exports.KEY_RE.test(key))
        return false;
    const body = key.slice(4, 44);
    const given = Buffer.from(key.slice(45), 'utf8');
    const want = Buffer.from(checksum(body, secret), 'utf8');
    return given.length === want.length && (0, node_crypto_1.timingSafeEqual)(given, want);
}
function safeEqual(a, b) {
    const x = (0, node_crypto_1.createHash)('sha256').update(a).digest();
    const y = (0, node_crypto_1.createHash)('sha256').update(b).digest();
    return (0, node_crypto_1.timingSafeEqual)(x, y);
}
//# sourceMappingURL=api-access.keys.js.map