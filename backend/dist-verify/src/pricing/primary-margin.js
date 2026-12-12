"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.readPrimaryMargin = readPrimaryMargin;
exports.applyPrimaryMargin = applyPrimaryMargin;
exports.validatePrimaryMargin = validatePrimaryMargin;
const generated_1 = require("../prisma/catalog/generated");
const app_exception_1 = require("../common/errors/app.exception");
const D = (v) => new generated_1.Prisma.Decimal(v);
const round1 = (d) => d.toDecimalPlaces(1, generated_1.Prisma.Decimal.ROUND_HALF_UP);
const money2 = (d) => d.toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP);
const MAX_BANDS = 24;
function readPrimaryMargin(raw) {
    const o = asObject(raw);
    if (!o)
        return null;
    if (Array.isArray(o.bands)) {
        const bands = [];
        for (const entry of o.bands) {
            const b = asObject(entry);
            if (!b)
                continue;
            const min = decStr(b.min);
            const max = decStr(b.max);
            const value = decStr(b.value);
            const mode = b.mode === 'percent' || b.mode === 'fixed' ? b.mode : null;
            if (min === null || max === null || value === null || mode === null)
                continue;
            bands.push({ min, max, mode, value });
        }
        return bands.length ? { kind: 'bands', bands } : null;
    }
    if (o.mode === 'percent' || o.mode === 'fixed') {
        const value = decStr(o.value);
        return value === null ? null : { kind: 'flat', mode: o.mode, value };
    }
    return null;
}
function applyPrimaryMargin(base, rule, bandKey) {
    const applied = applyMargin(base, rule, bandKey);
    if (applied === null)
        return money2(base);
    const out = round1(applied);
    return out.lessThan(base) ? money2(base) : money2(out);
}
function applyMargin(base, rule, bandKey) {
    if (!rule)
        return null;
    if (rule.kind === 'flat')
        return applyOne(base, rule.mode, rule.value);
    for (const b of rule.bands) {
        if (bandKey.gte(D(b.min)) && bandKey.lte(D(b.max))) {
            return applyOne(base, b.mode, b.value);
        }
    }
    return null;
}
function applyOne(base, mode, value) {
    return mode === 'percent'
        ? base.plus(base.mul(D(value)).div(100))
        : base.plus(D(value));
}
function validatePrimaryMargin(input) {
    if (!input || input.kind == null || input.kind === 'none' || input.kind === '') {
        return null;
    }
    if (input.kind === 'flat') {
        const mode = mustMode(input.mode);
        const value = mustAmount(input.value, 'The margin value');
        if (mode === 'percent')
            mustPercent(value);
        return { mode, value };
    }
    if (input.kind === 'bands') {
        const rows = input.bands ?? [];
        if (rows.length === 0) {
            throw app_exception_1.AppException.validation('Add at least one band, or set the policy to a flat margin.');
        }
        if (rows.length > MAX_BANDS) {
            throw app_exception_1.AppException.validation(`Too many bands (max ${MAX_BANDS}).`);
        }
        const bands = rows.map((r, i) => {
            const label = `Band ${i + 1}`;
            const min = mustAmount(r.min, `${label} minimum`);
            const max = mustAmount(r.max, `${label} maximum`);
            if (D(max).lessThan(D(min))) {
                throw app_exception_1.AppException.validation(`${label}: the maximum (${max}) is below the minimum (${min}).`);
            }
            const mode = mustMode(r.mode, label);
            const value = mustAmount(r.value, `${label} value`);
            if (mode === 'percent')
                mustPercent(value, label);
            return { min, max, mode, value };
        });
        const sorted = [...bands].sort((a, b) => (D(a.min).lessThan(D(b.min)) ? -1 : 1));
        for (let i = 1; i < sorted.length; i++) {
            const prev = sorted[i - 1];
            const cur = sorted[i];
            if (D(cur.min).lte(D(prev.max))) {
                throw app_exception_1.AppException.validation(`Bands ${prev.min}–${prev.max} and ${cur.min}–${cur.max} overlap. ` +
                    'Every band must cover a distinct range.');
            }
        }
        return { bands };
    }
    throw app_exception_1.AppException.validation(`Unknown primary margin type "${input.kind}".`);
}
function asObject(raw) {
    let v = raw;
    if (typeof v === 'string') {
        try {
            v = JSON.parse(v);
        }
        catch {
            return null;
        }
    }
    return v && typeof v === 'object' && !Array.isArray(v)
        ? v
        : null;
}
function decStr(v) {
    if (typeof v !== 'string' && typeof v !== 'number')
        return null;
    const s = String(v).trim();
    if (!/^\d+(\.\d{1,2})?$/.test(s))
        return null;
    return s;
}
function mustAmount(v, label) {
    const s = decStr(v);
    if (s === null) {
        throw app_exception_1.AppException.validation(`${label} must be a number with at most 2 decimals.`);
    }
    return s;
}
function mustMode(v, label = 'The margin') {
    if (v === 'percent' || v === 'fixed')
        return v;
    throw app_exception_1.AppException.validation(`${label} must be a percentage or a fixed amount.`);
}
function mustPercent(value, label = 'The margin') {
    if (D(value).greaterThan(D('1000'))) {
        throw app_exception_1.AppException.validation(`${label} percentage (${value}%) looks wrong.`);
    }
}
//# sourceMappingURL=primary-margin.js.map