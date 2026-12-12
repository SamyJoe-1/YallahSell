"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseWindowBound = parseWindowBound;
exports.windowDays = windowDays;
exports.grainFor = grainFor;
exports.previousWindow = previousWindow;
exports.grainSql = grainSql;
exports.bucketGrid = bucketGrid;
const MONTHS = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
function parseWindowBound(s, endOfDay = false) {
    const iso = s.length > 10 ? s : `${s}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`;
    const d = new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`);
    if (Number.isNaN(d.getTime())) {
        throw new Error(`Invalid date: ${s}`);
    }
    return d;
}
function windowDays(w) {
    return Math.max(1, Math.round((w.to.getTime() - w.from.getTime()) / 86_400_000));
}
function grainFor(w) {
    const d = windowDays(w);
    if (d <= 35)
        return 'day';
    if (d <= 182)
        return 'week';
    if (d <= 1097)
        return 'month';
    return 'year';
}
function previousWindow(w) {
    const span = w.to.getTime() - w.from.getTime();
    return { from: new Date(w.from.getTime() - span), to: new Date(w.from.getTime()) };
}
function utcParts(d) {
    return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
}
function pad(n) {
    return String(n).padStart(2, '0');
}
function isoWeek(d) {
    const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const day = (t.getUTCDay() + 6) % 7;
    t.setUTCDate(t.getUTCDate() - day + 3);
    const firstThursday = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
    const week = 1 +
        Math.round(((t.getTime() - firstThursday.getTime()) / 86_400_000 -
            3 +
            ((firstThursday.getUTCDay() + 6) % 7)) /
            7);
    return { year: t.getUTCFullYear(), week };
}
function grainSql(grain) {
    switch (grain) {
        case 'day':
            return { format: '%Y-%m-%d' };
        case 'week':
            return { format: '%x-W%v' };
        case 'month':
            return { format: '%Y-%m' };
        case 'year':
            return { format: '%Y' };
    }
}
function keyOf(d, grain) {
    const { y, m, d: day } = utcParts(d);
    switch (grain) {
        case 'day':
            return { key: `${y}-${pad(m + 1)}-${pad(day)}`, label: `${MONTHS[m]} ${day}` };
        case 'week': {
            const { year, week } = isoWeek(d);
            return { key: `${year}-W${pad(week)}`, label: `W${week}` };
        }
        case 'month':
            return { key: `${y}-${pad(m + 1)}`, label: `${MONTHS[m]} ${String(y).slice(2)}` };
        case 'year':
            return { key: `${y}`, label: `${y}` };
    }
}
function stepStart(d, grain) {
    const { y, m, d: day } = utcParts(d);
    switch (grain) {
        case 'day':
            return new Date(Date.UTC(y, m, day));
        case 'week': {
            const dow = (new Date(Date.UTC(y, m, day)).getUTCDay() + 6) % 7;
            return new Date(Date.UTC(y, m, day - dow));
        }
        case 'month':
            return new Date(Date.UTC(y, m, 1));
        case 'year':
            return new Date(Date.UTC(y, 0, 1));
    }
}
function advance(d, grain) {
    const { y, m, d: day } = utcParts(d);
    switch (grain) {
        case 'day':
            return new Date(Date.UTC(y, m, day + 1));
        case 'week':
            return new Date(Date.UTC(y, m, day + 7));
        case 'month':
            return new Date(Date.UTC(y, m + 1, 1));
        case 'year':
            return new Date(Date.UTC(y + 1, 0, 1));
    }
}
function bucketGrid(w, grain) {
    const out = [];
    let cursor = stepStart(w.from, grain);
    const seen = new Set();
    for (let i = 0; i < 4000 && cursor < w.to; i++) {
        const k = keyOf(cursor, grain);
        if (!seen.has(k.key)) {
            seen.add(k.key);
            out.push(k);
        }
        cursor = advance(cursor, grain);
    }
    return out;
}
//# sourceMappingURL=reports.range.js.map