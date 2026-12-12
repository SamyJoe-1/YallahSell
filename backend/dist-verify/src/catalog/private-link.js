"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mintPrivateLinkToken = mintPrivateLinkToken;
exports.verifyPrivateLinkToken = verifyPrivateLinkToken;
const node_crypto_1 = require("node:crypto");
const SIG_BYTES = 6;
const SIG_CHARS = 8;
const VERSION = 'pv2:';
function secret() {
    const s = process.env.PRIVATE_LINK_SECRET ?? '';
    return s.length >= 32 ? s : null;
}
function sign(merchantId, slug, key) {
    return (0, node_crypto_1.createHmac)('sha256', key)
        .update(`${VERSION}${merchantId}:${slug}`)
        .digest()
        .subarray(0, SIG_BYTES)
        .toString('base64url');
}
function mintPrivateLinkToken(claims) {
    const key = secret();
    if (!key || !/^\d{1,20}$/.test(claims.merchantId))
        return null;
    return (BigInt(claims.merchantId).toString(36) +
        sign(claims.merchantId, claims.slug, key));
}
function verifyPrivateLinkToken(token, slug) {
    const key = secret();
    if (!key || slug === '' || slug.length > 255)
        return null;
    if (token.length <= SIG_CHARS || token.length > SIG_CHARS + 14)
        return null;
    const idPart = token.slice(0, token.length - SIG_CHARS);
    const sigPart = token.slice(-SIG_CHARS);
    if (!/^[0-9a-z]+$/.test(idPart))
        return null;
    let merchantId;
    try {
        merchantId = [...idPart].reduce((n, c) => n * 36n + BigInt(parseInt(c, 36)), 0n).toString();
    }
    catch {
        return null;
    }
    const given = Buffer.from(sigPart, 'base64url');
    const expected = Buffer.from(sign(merchantId, slug, key), 'base64url');
    if (given.length !== SIG_BYTES || !(0, node_crypto_1.timingSafeEqual)(given, expected)) {
        return null;
    }
    return { merchantId, slug };
}
//# sourceMappingURL=private-link.js.map