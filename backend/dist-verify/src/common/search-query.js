"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseSearch = parseSearch;
exports.searchWhere = searchWhere;
exports.intId = intId;
function parseSearch(raw) {
    const q = (raw ?? '').trim();
    if (!q)
        return { id: null, words: [] };
    if (/^\d{1,18}$/.test(q))
        return { id: BigInt(q), words: [] };
    return { id: null, words: q.split(/\s+/).filter(Boolean) };
}
function searchWhere(raw, fieldsFor, idWhere) {
    const { id, words } = parseSearch(raw);
    if (id !== null) {
        const cond = idWhere(id);
        return { OR: cond ? [cond] : [] };
    }
    if (!words.length)
        return undefined;
    return { AND: words.map((w) => ({ OR: fieldsFor(w) })) };
}
function intId(id) {
    return id <= 2147483647n ? Number(id) : null;
}
//# sourceMappingURL=search-query.js.map