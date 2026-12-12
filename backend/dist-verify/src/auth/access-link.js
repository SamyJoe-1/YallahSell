"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ACCESS_LINK_TTL_SEC = void 0;
exports.newAccessToken = newAccessToken;
exports.hashAccessToken = hashAccessToken;
exports.accessLinkRedisKey = accessLinkRedisKey;
exports.buildAccessLinkUrl = buildAccessLinkUrl;
const node_crypto_1 = require("node:crypto");
exports.ACCESS_LINK_TTL_SEC = 300;
function newAccessToken() {
    return (0, node_crypto_1.randomBytes)(32).toString('hex');
}
function hashAccessToken(raw) {
    return (0, node_crypto_1.createHash)('sha256').update(raw).digest('hex');
}
function accessLinkRedisKey(rawToken) {
    return `access:link:${hashAccessToken(rawToken)}`;
}
function buildAccessLinkUrl(base, rawToken) {
    return new URL(`/access/${rawToken}`, base).toString();
}
//# sourceMappingURL=access-link.js.map