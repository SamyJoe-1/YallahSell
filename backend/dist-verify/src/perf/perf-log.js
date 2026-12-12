"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.perfLog = exports.perfContext = void 0;
const node_async_hooks_1 = require("node:async_hooks");
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const common_1 = require("@nestjs/common");
const runtime_flags_1 = require("../common/runtime-flags");
const als = new node_async_hooks_1.AsyncLocalStorage();
exports.perfContext = {
    run(fn) {
        als.run({ queries: [] }, fn);
    },
    recordQuery(sql, ms) {
        const store = als.getStore();
        if (!store)
            return;
        store.queries.push({ sql, ms });
    },
    takeQueries() {
        const store = als.getStore();
        if (!store)
            return [];
        const queries = store.queries;
        store.queries = [];
        return queries;
    },
};
const logger = new common_1.Logger('PerfLog');
const ROOT = process.env.PERF_LOG_DIR ?? (0, node_path_1.join)(process.cwd(), 'logs', 'perf');
const RETENTION_DAYS = Number(process.env.PERF_LOG_RETENTION_DAYS ?? 14);
const FLUSH_INTERVAL_MS = 2_000;
const FLUSH_THRESHOLD = 500;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_RE = /^\d{2}\.jsonl$/;
function pad2(n) {
    return String(n).padStart(2, '0');
}
function dayKey(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
let buffer = [];
let flushTimer = null;
let flushing = false;
let lastCleanupDay = '';
async function flush() {
    if (flushing || buffer.length === 0)
        return;
    flushing = true;
    const batch = buffer;
    buffer = [];
    try {
        const groups = new Map();
        for (const item of batch) {
            const key = `${item.day}/${item.hour}`;
            const arr = groups.get(key);
            if (arr)
                arr.push(item.line);
            else
                groups.set(key, [item.line]);
        }
        for (const [key, lines] of groups) {
            const [day, hour] = key.split('/');
            const dir = (0, node_path_1.join)(ROOT, day);
            await (0, promises_1.mkdir)(dir, { recursive: true });
            await (0, promises_1.appendFile)((0, node_path_1.join)(dir, `${hour}.jsonl`), lines.join('\n') + '\n', 'utf8');
        }
    }
    catch (e) {
        logger.warn(`Perf log flush failed: ${e.message}`);
    }
    finally {
        flushing = false;
    }
}
async function cleanupOldDays(today) {
    if (lastCleanupDay === today)
        return;
    lastCleanupDay = today;
    try {
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - RETENTION_DAYS);
        const cutoffKey = dayKey(cutoff);
        const entries = await (0, promises_1.readdir)(ROOT, { withFileTypes: true });
        for (const e of entries) {
            if (e.isDirectory() && DAY_RE.test(e.name) && e.name < cutoffKey) {
                await (0, promises_1.rm)((0, node_path_1.join)(ROOT, e.name), { recursive: true, force: true });
                logger.log(`Perf log retention: deleted ${e.name}`);
            }
        }
    }
    catch (e) {
        if (e.code !== 'ENOENT') {
            logger.warn(`Perf log cleanup failed: ${e.message}`);
        }
    }
}
exports.perfLog = {
    write(entry) {
        if (!runtime_flags_1.runtimeFlags.perfLogMode)
            return;
        const now = new Date();
        const day = dayKey(now);
        buffer.push({
            day,
            hour: pad2(now.getHours()),
            line: JSON.stringify(entry),
        });
        void cleanupOldDays(day);
        if (buffer.length >= FLUSH_THRESHOLD) {
            void flush();
        }
        else if (!flushTimer) {
            flushTimer = setInterval(() => {
                void flush();
                if (buffer.length === 0 && flushTimer && !flushing) {
                    clearInterval(flushTimer);
                    flushTimer = null;
                }
            }, FLUSH_INTERVAL_MS);
            flushTimer.unref();
        }
    },
    async flushNow() {
        await flush();
    },
    async purgeAll() {
        buffer = [];
        lastCleanupDay = '';
        let deleted = 0;
        try {
            const entries = await (0, promises_1.readdir)(ROOT, { withFileTypes: true });
            for (const e of entries) {
                if (e.isDirectory() && DAY_RE.test(e.name)) {
                    await (0, promises_1.rm)((0, node_path_1.join)(ROOT, e.name), { recursive: true, force: true });
                    deleted++;
                }
            }
        }
        catch (e) {
            if (e.code !== 'ENOENT')
                throw e;
        }
        logger.log(`Perf logs purged: ${deleted} day folder(s) deleted`);
        return deleted;
    },
    async listDays() {
        try {
            const entries = await (0, promises_1.readdir)(ROOT, { withFileTypes: true });
            return entries
                .filter((e) => e.isDirectory() && DAY_RE.test(e.name))
                .map((e) => e.name)
                .sort()
                .reverse();
        }
        catch {
            return [];
        }
    },
    async listHours(day) {
        if (!DAY_RE.test(day))
            return [];
        try {
            const files = await (0, promises_1.readdir)((0, node_path_1.join)(ROOT, day));
            return files
                .filter((f) => HOUR_RE.test(f))
                .map((f) => f.slice(0, 2))
                .sort()
                .reverse();
        }
        catch {
            return [];
        }
    },
    async readEntries(options) {
        const { day, hour, type, route, navId, minMs, offset, limit } = options;
        if (!DAY_RE.test(day))
            return { entries: [], total: 0 };
        const hours = hour !== undefined ? [pad2(Number(hour))] : await this.listHours(day);
        const all = [];
        for (const h of hours) {
            let content;
            try {
                content = await (0, promises_1.readFile)((0, node_path_1.join)(ROOT, day, `${h}.jsonl`), 'utf8');
            }
            catch {
                continue;
            }
            for (const line of content.split('\n')) {
                if (!line)
                    continue;
                try {
                    all.push(JSON.parse(line));
                }
                catch {
                }
            }
        }
        let filtered = all;
        if (type)
            filtered = filtered.filter((e) => e.type === type);
        if (route) {
            const needle = route.toLowerCase();
            filtered = filtered.filter((e) => (e.page ?? '').toLowerCase().includes(needle));
        }
        if (navId)
            filtered = filtered.filter((e) => e.navId === navId);
        if (minMs !== undefined) {
            filtered = filtered.filter((e) => e.type === 'operation' ? e.serverMs >= minMs : e.durationMs >= minMs);
        }
        filtered.reverse();
        return {
            entries: filtered.slice(offset, offset + limit),
            total: filtered.length,
        };
    },
};
//# sourceMappingURL=perf-log.js.map