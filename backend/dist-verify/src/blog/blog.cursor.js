"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.encodeCursor = encodeCursor;
exports.decodeCursor = decodeCursor;
function encodeCursor(at, id) {
    return Buffer.from(`${at.getTime()}:${id.toString()}`).toString('base64url');
}
function decodeCursor(raw) {
    if (!raw || raw.length > 64)
        return null;
    try {
        const [ms, id] = Buffer.from(raw, 'base64url').toString('utf8').split(':');
        if (!/^\d{1,15}$/.test(ms) || !/^\d{1,19}$/.test(id))
            return null;
        return { at: new Date(Number(ms)), id: BigInt(id) };
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=blog.cursor.js.map