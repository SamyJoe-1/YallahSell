"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isValidTimeZone = isValidTimeZone;
exports.naiveWallClockToInstant = naiveWallClockToInstant;
const NAIVE_DATETIME = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/;
const formatters = new Map();
function formatterFor(timeZone) {
    let f = formatters.get(timeZone);
    if (!f) {
        f = new Intl.DateTimeFormat('en-US', {
            timeZone,
            hourCycle: 'h23',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
        });
        formatters.set(timeZone, f);
    }
    return f;
}
function isValidTimeZone(tz) {
    if (typeof tz !== 'string' || tz.length === 0 || tz.length > 64)
        return false;
    try {
        formatterFor(tz);
        return true;
    }
    catch {
        return false;
    }
}
function offsetMs(utcMs, timeZone) {
    const parts = formatterFor(timeZone).formatToParts(new Date(utcMs));
    const get = (t) => Number(parts.find((p) => p.type === t)?.value);
    const asIfUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    return asIfUtc - Math.floor(utcMs / 1000) * 1000;
}
function naiveWallClockToInstant(value, timeZone) {
    const m = NAIVE_DATETIME.exec(value.trim());
    if (!m)
        return null;
    const [, y, mo, d, h, mi, s, ms] = m;
    const guess = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), s ? Number(s) : 0, ms ? Number(ms.padEnd(3, '0')) : 0);
    const roll = new Date(guess);
    if (roll.getUTCFullYear() !== Number(y) ||
        roll.getUTCMonth() !== Number(mo) - 1 ||
        roll.getUTCDate() !== Number(d) ||
        roll.getUTCHours() !== Number(h) ||
        roll.getUTCMinutes() !== Number(mi)) {
        return null;
    }
    const first = guess - offsetMs(guess, timeZone);
    const second = guess - offsetMs(first, timeZone);
    return new Date(second);
}
//# sourceMappingURL=zoned-time.js.map