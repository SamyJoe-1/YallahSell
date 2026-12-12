"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getOrLoadStamped = getOrLoadStamped;
exports.nsStamp = nsStamp;
async function getOrLoadStamped(cache, key, ttlSec, stamp, load) {
    const build = async () => {
        const s = await stamp();
        return { __s: s, d: await load() };
    };
    let doc = await cache.getOrLoad(key, ttlSec, build);
    if (doc.__s !== (await stamp())) {
        await cache.del(key);
        doc = await cache.getOrLoad(key, ttlSec, build);
    }
    return doc.d;
}
function nsStamp(cache, namespaces) {
    return async () => (await cache.mgetStrings(namespaces.map((n) => `ver:${n}`))).map((v) => v ?? '0').join('.');
}
//# sourceMappingURL=stamped.js.map