"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nsStamp = exports.getOrLoadStamped = exports.orderMoneyFallbackKey = exports.orderCountsStableKey = exports.orderListStableKey = exports.ORDER_COUNTRIES_TTL = exports.orderCountriesKey = exports.ORDER_FEE_PROFILE_TTL = exports.orderFeeProfileKey = exports.SELL_CFG_NS = exports.ORDER_FILTER_OPT_TTL = exports.orderFilterOptKey = exports.ORDER_AGENTS_TTL = exports.ORDER_AGENTS_KEY = exports.ORDER_MONEY_TTL = exports.orderMoneyKey = exports.ORDER_MONEY_NS = exports.ORDER_COUNTS_TTL = exports.orderCountsKey = exports.OPS_PERF_CACHE_NS = exports.AGENT_PERF_CACHE_NS = exports.INSIGHTS_CACHE_NS = exports.REPORTS_CACHE_NS = exports.ORDER_COUNTS_NS = exports.ORDER_LIST_TTL = exports.orderListKey = exports.ORDER_LIST_NS = exports.ORDER_FIN_NS = exports.ORDER_FIN_TTL = exports.orderFinKey = exports.ORDER_ACTIVITY_TTL = exports.ORDER_DOC_NS = exports.ORDER_DOC_DEP_NS = exports.ORDER_TTL = exports.orderCacheKey = exports.REASONS_TTL = exports.REASONS_KEY = void 0;
exports.noteOrderCountry = noteOrderCountry;
exports.noteOrderAssignee = noteOrderAssignee;
exports.bumpOrderViews = bumpOrderViews;
exports.REASONS_KEY = 'cat:reasons:all';
exports.REASONS_TTL = 30 * 24 * 60 * 60;
const orderCacheKey = (id) => `ord:one:${id}`;
exports.orderCacheKey = orderCacheKey;
exports.ORDER_TTL = 24 * 60 * 60;
exports.ORDER_DOC_DEP_NS = ['catalog', 'sellcfg', 'orderfin', 'ordone'];
exports.ORDER_DOC_NS = 'ordone';
exports.ORDER_ACTIVITY_TTL = 24 * 60 * 60;
const orderFinKey = (id) => `ord:fin:${id}`;
exports.orderFinKey = orderFinKey;
exports.ORDER_FIN_TTL = 24 * 60 * 60;
exports.ORDER_FIN_NS = 'orderfin';
exports.ORDER_LIST_NS = 'ordlist';
const orderListKey = (version, signature) => `ord:list:v${version}:${signature}`;
exports.orderListKey = orderListKey;
exports.ORDER_LIST_TTL = 6 * 60 * 60;
exports.ORDER_COUNTS_NS = 'ordcounts';
exports.REPORTS_CACHE_NS = 'reports';
exports.INSIGHTS_CACHE_NS = 'insights';
exports.AGENT_PERF_CACHE_NS = 'agentperf';
exports.OPS_PERF_CACHE_NS = 'opperf';
const orderCountsKey = (version, signature) => `ord:counts:v${version}:${signature}`;
exports.orderCountsKey = orderCountsKey;
exports.ORDER_COUNTS_TTL = 6 * 60 * 60;
exports.ORDER_MONEY_NS = 'ordmoney';
const orderMoneyKey = (version, signature) => `ord:money:v${version}:${signature}`;
exports.orderMoneyKey = orderMoneyKey;
exports.ORDER_MONEY_TTL = 6 * 60 * 60;
exports.ORDER_AGENTS_KEY = 'ord:agents:all';
exports.ORDER_AGENTS_TTL = 24 * 60 * 60;
const orderFilterOptKey = (kind, q) => `ord:fopt:${kind}:${q || '*'}`;
exports.orderFilterOptKey = orderFilterOptKey;
exports.ORDER_FILTER_OPT_TTL = 6 * 60 * 60;
exports.SELL_CFG_NS = 'sellcfg';
const orderFeeProfileKey = (countryId, operation) => `ord:fprof:${countryId}:${operation}`;
exports.orderFeeProfileKey = orderFeeProfileKey;
exports.ORDER_FEE_PROFILE_TTL = 30 * 24 * 60 * 60;
const orderCountriesKey = (scope) => `ord:countries:${scope}`;
exports.orderCountriesKey = orderCountriesKey;
exports.ORDER_COUNTRIES_TTL = 30 * 24 * 60 * 60;
async function noteOrderCountry(cache, countryId, merchantId) {
    await cache.del((0, exports.orderCountriesKey)(`u:${merchantId}`));
    const all = await cache.get((0, exports.orderCountriesKey)('all'));
    if (all && !all.includes(countryId))
        await cache.del((0, exports.orderCountriesKey)('all'));
}
async function noteOrderAssignee(cache, agentId) {
    if (agentId !== null)
        await cache.del((0, exports.orderCountriesKey)(`u:${agentId}`));
}
async function bumpOrderViews(cache) {
    await Promise.all([
        cache.bumpVersion(exports.ORDER_LIST_NS),
        cache.bumpVersion(exports.ORDER_COUNTS_NS),
    ]);
}
const orderListStableKey = (signature) => `ord:list2:${signature}`;
exports.orderListStableKey = orderListStableKey;
const orderCountsStableKey = (signature) => `ord:cnt2:${signature}`;
exports.orderCountsStableKey = orderCountsStableKey;
const orderMoneyFallbackKey = (signature) => `ord:mny2:${signature}`;
exports.orderMoneyFallbackKey = orderMoneyFallbackKey;
var stamped_1 = require("../cache/stamped");
Object.defineProperty(exports, "getOrLoadStamped", { enumerable: true, get: function () { return stamped_1.getOrLoadStamped; } });
Object.defineProperty(exports, "nsStamp", { enumerable: true, get: function () { return stamped_1.nsStamp; } });
//# sourceMappingURL=orders.cache.js.map