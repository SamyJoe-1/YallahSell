"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SUFFIX_MAX_LEN = exports.PREFIX_MAX_LEN = void 0;
exports.prefixProblem = prefixProblem;
exports.suffixProblem = suffixProblem;
exports.normalizePrefix = normalizePrefix;
exports.normalizeSuffix = normalizeSuffix;
exports.displayOrderId = displayOrderId;
exports.splitPrefixedId = splitPrefixedId;
exports.splitSuffixedId = splitSuffixedId;
exports.splitDecoratedId = splitDecoratedId;
exports.PREFIX_MAX_LEN = 5;
exports.SUFFIX_MAX_LEN = 5;
const PREFIX_SHAPE = /^[A-Za-z0-9-]{1,5}$/;
const SUFFIX_SHAPE = /^[A-Za-z0-9-]{1,5}$/;
function prefixProblem(prefix) {
    if (!PREFIX_SHAPE.test(prefix)) {
        return `The ID prefix is 1 to ${exports.PREFIX_MAX_LEN} characters: letters, digits or "-".`;
    }
    if (!/[A-Za-z]/.test(prefix)) {
        return 'The ID prefix must contain at least one letter.';
    }
    if (/\d$/.test(prefix)) {
        return 'The ID prefix cannot end with a digit.';
    }
    if (Number.isFinite(Number(`${prefix}1`))) {
        return 'That ID prefix would read as a number in the exported sheet. Pick another.';
    }
    return null;
}
function suffixProblem(suffix) {
    if (!SUFFIX_SHAPE.test(suffix)) {
        return `The ID suffix is 1 to ${exports.SUFFIX_MAX_LEN} characters: letters, digits or "-".`;
    }
    if (!/[A-Za-z]/.test(suffix)) {
        return 'The ID suffix must contain at least one letter.';
    }
    if (/\d$/.test(suffix)) {
        return 'The ID suffix cannot end with a digit.';
    }
    if (Number.isFinite(Number(`${suffix}1`))) {
        return 'That ID suffix would read as a number in the exported sheet. Pick another.';
    }
    return null;
}
function normalizePrefix(raw) {
    const v = (raw ?? '').trim();
    return v === '' ? null : v;
}
function normalizeSuffix(raw) {
    const v = (raw ?? '').trim();
    return v === '' ? null : v;
}
function displayOrderId(id, prefix, suffix) {
    return `${prefix ?? ''}${id}${suffix ?? ''}`;
}
function splitPrefixedId(token) {
    const m = /^([A-Za-z0-9-]{0,4}[A-Za-z-])(\d{1,15})$/.exec(token);
    if (!m)
        return null;
    if (prefixProblem(m[1]) !== null)
        return null;
    return { prefix: m[1], id: BigInt(m[2]) };
}
function splitSuffixedId(token) {
    const m = /^(\d{1,15})([A-Za-z0-9-]{1,5})$/.exec(token);
    if (!m)
        return null;
    if (suffixProblem(m[2]) !== null)
        return null;
    return { id: BigInt(m[1]), suffix: m[2] };
}
function splitDecoratedId(token) {
    const m = /^([A-Za-z0-9-]{0,5}?)(\d{1,15})([A-Za-z0-9-]{0,5})$/.exec(token);
    if (!m || (!m[1] && !m[3]))
        return null;
    if (m[1] && prefixProblem(m[1]) !== null)
        return null;
    if (m[3] && suffixProblem(m[3]) !== null)
        return null;
    return { prefix: m[1] || null, id: BigInt(m[2]), suffix: m[3] || null };
}
//# sourceMappingURL=order-prefix.js.map