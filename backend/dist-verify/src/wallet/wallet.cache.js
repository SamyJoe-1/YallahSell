"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WALLET_STAMP_NS = exports.walletListStableKey = exports.WALLET_LIST_TTL = exports.walletListKey = exports.WALLET_LIST_NS = exports.WALLET_LIFETIME_TTL = exports.walletFeesNs = exports.walletLifetimeKey = exports.WALLET_OVERVIEW_TTL = exports.walletOverviewKey = void 0;
const walletOverviewKey = (userId) => `wallet:ov:v3:u${userId}`;
exports.walletOverviewKey = walletOverviewKey;
exports.WALLET_OVERVIEW_TTL = 24 * 60 * 60;
const walletLifetimeKey = (userId) => `wallet:life:r6:u${userId}`;
exports.walletLifetimeKey = walletLifetimeKey;
const walletFeesNs = (userId) => `walletfees:${userId}`;
exports.walletFeesNs = walletFeesNs;
exports.WALLET_LIFETIME_TTL = 24 * 60 * 60;
exports.WALLET_LIST_NS = 'wallet-list';
const walletListKey = (version, signature) => `wallet:list:v${version}:${signature}`;
exports.walletListKey = walletListKey;
exports.WALLET_LIST_TTL = 6 * 60 * 60;
const walletListStableKey = (kind, signature) => `wallet:${kind}2:${signature}`;
exports.walletListStableKey = walletListStableKey;
exports.WALLET_STAMP_NS = [exports.WALLET_LIST_NS, 'admincount'];
//# sourceMappingURL=wallet.cache.js.map