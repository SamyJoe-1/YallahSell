"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.logStats = void 0;
exports.statsKey = statsKey;
exports.foldStats = foldStats;
const common_1 = require("@nestjs/common");
const log_sections_1 = require("./log-sections");
const logger = new common_1.Logger('LogStats');
let sink = null;
const FLUSH_INTERVAL_MS = 5_000;
const MAX_FIELDS = 4_000;
const TTL_SEC = Number(process.env.APP_LOG_RETENTION_DAYS ?? 14) * 86_400;
let pending = new Map();
let pendingDay = '';
let timer = null;
let flushing = false;
function pad2(n) {
    return String(n).padStart(2, '0');
}
function dayKey(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function bump(field) {
    if (!pending.has(field) && pending.size >= MAX_FIELDS)
        return;
    pending.set(field, (pending.get(field) ?? 0) + 1);
}
async function flush() {
    if (flushing || pending.size === 0)
        return;
    if (!sink?.available) {
        return;
    }
    flushing = true;
    const batch = pending;
    const day = pendingDay;
    pending = new Map();
    try {
        await sink.incrMany(statsKey(day), batch, TTL_SEC);
    }
    catch (e) {
        logger.warn(`Stat flush failed, ${batch.size} field(s) dropped: ${e.message}`);
    }
    finally {
        flushing = false;
    }
}
function ensureTimer() {
    if (timer)
        return;
    timer = setInterval(() => void flush(), FLUSH_INTERVAL_MS);
    timer.unref();
}
function statsKey(day) {
    return `logstat:${day}`;
}
exports.logStats = {
    setSink(next) {
        sink = next;
    },
    record(input) {
        const day = dayKey(new Date());
        if (day !== pendingDay) {
            if (pending.size > 0)
                void flush();
            pendingDay = day;
        }
        const outcome = input.ok ? 'ok' : 'err';
        bump(`all|${outcome}`);
        bump(`sec|${input.section ?? log_sections_1.GENERAL_SECTION}|${outcome}`);
        if (input.op)
            bump(`op|${input.op.slice(0, 80)}|${outcome}`);
        if (input.route)
            bump(`route|${(0, log_sections_1.normalizeRoute)(input.route)}|${outcome}`);
        ensureTimer();
    },
    async flushNow() {
        await flush();
    },
    async read(day) {
        await flush();
        if (!sink)
            return null;
        return sink.readHash(statsKey(day));
    },
    async reset(day) {
        pending = new Map();
        if (!sink)
            return;
        await sink.drop(statsKey(day)).catch(() => undefined);
    },
    isAvailable() {
        return sink?.available ?? false;
    },
};
function foldStats(hash) {
    const empty = { key: 'all', ok: 0, err: 0, errorRate: 0 };
    if (!hash) {
        return {
            available: false,
            total: empty,
            sections: [],
            operations: [],
            routes: [],
        };
    }
    const buckets = {
        sec: new Map(),
        op: new Map(),
        route: new Map(),
    };
    let allOk = 0;
    let allErr = 0;
    for (const [field, raw] of Object.entries(hash)) {
        const value = Number(raw) || 0;
        if (field === 'all|ok') {
            allOk = value;
            continue;
        }
        if (field === 'all|err') {
            allErr = value;
            continue;
        }
        const first = field.indexOf('|');
        const last = field.lastIndexOf('|');
        if (first <= 0 || last <= first)
            continue;
        const dim = field.slice(0, first);
        const name = field.slice(first + 1, last);
        const outcome = field.slice(last + 1);
        const bucket = buckets[dim];
        if (!bucket)
            continue;
        const row = bucket.get(name) ?? { ok: 0, err: 0 };
        if (outcome === 'ok')
            row.ok += value;
        else if (outcome === 'err')
            row.err += value;
        bucket.set(name, row);
    }
    const toRows = (m) => [...m.entries()]
        .map(([key, v]) => ({
        key,
        ok: v.ok,
        err: v.err,
        errorRate: rate(v.ok, v.err),
    }))
        .sort((a, b) => b.err - a.err || b.errorRate - a.errorRate);
    return {
        available: true,
        total: { key: 'all', ok: allOk, err: allErr, errorRate: rate(allOk, allErr) },
        sections: toRows(buckets.sec),
        operations: toRows(buckets.op),
        routes: toRows(buckets.route),
    };
}
function rate(ok, err) {
    const total = ok + err;
    if (total === 0)
        return 0;
    return Math.round((err / total) * 1000) / 10;
}
//# sourceMappingURL=log-stats.js.map