"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.YMD = exports.isOpen = void 0;
exports.canMove = canMove;
exports.parseYmd = parseYmd;
exports.toYmd = toYmd;
exports.addMonths = addMonths;
exports.addPeriod = addPeriod;
exports.daysLeft = daysLeft;
exports.nextExpiry = nextExpiry;
exports.canPay = canPay;
exports.stageFor = stageFor;
exports.toBase = toBase;
const generated_1 = require("../prisma/catalog/generated");
const EDGES = {
    due: ['submitted', 'paid', 'void'],
    submitted: ['paid', 'rejected', 'void'],
    paid: [],
    rejected: [],
    void: [],
};
function canMove(from, to) {
    return EDGES[from].includes(to);
}
const isOpen = (s) => s === 'due' || s === 'submitted';
exports.isOpen = isOpen;
exports.YMD = /^\d{4}-\d{2}-\d{2}$/;
function parseYmd(v) {
    if (!exports.YMD.test(v))
        throw new Error(`bad date ${v}`);
    const d = new Date(`${v}T00:00:00.000Z`);
    if (Number.isNaN(d.getTime()) || toYmd(d) !== v)
        throw new Error(`bad date ${v}`);
    return d;
}
function toYmd(d) {
    return d.toISOString().slice(0, 10);
}
function addMonths(ymd, months) {
    const d = parseYmd(ymd);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + months;
    const day = d.getUTCDate();
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return toYmd(new Date(Date.UTC(y, m, Math.min(day, last))));
}
function addPeriod(ymd, period) {
    if (period === 'monthly')
        return addMonths(ymd, 1);
    if (period === 'yearly')
        return addMonths(ymd, 12);
    throw new Error('manual periods have no automatic length');
}
function daysLeft(expires, today) {
    return Math.round((parseYmd(expires).getTime() - parseYmd(today).getTime()) / 86_400_000);
}
function nextExpiry(oldExpiry, today, period) {
    const from = daysLeft(oldExpiry, today) >= 0 ? oldExpiry : today;
    return addPeriod(from, period);
}
function canPay(chargeStatus, left) {
    return chargeStatus === 'due' && left <= 7;
}
function stageFor(left) {
    if (left < 0)
        return 4;
    if (left === 0)
        return 3;
    if (left <= 3)
        return 2;
    if (left <= 7)
        return 1;
    return 0;
}
function toBase(amountSrc, rate) {
    return rate.isZero()
        ? amountSrc.toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP)
        : amountSrc.div(rate).toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP);
}
//# sourceMappingURL=subscription-status.js.map