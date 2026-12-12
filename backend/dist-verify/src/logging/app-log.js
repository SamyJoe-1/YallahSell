"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.appLog = exports.LOG_LEVELS = void 0;
exports.redact = redact;
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const common_1 = require("@nestjs/common");
const log_sections_1 = require("./log-sections");
exports.LOG_LEVELS = ['error', 'warn', 'info'];
const logger = new common_1.Logger('AppLog');
const ROOT = process.env.APP_LOG_DIR ?? (0, node_path_1.join)(process.cwd(), 'logs', 'app');
const RETENTION_DAYS = Number(process.env.APP_LOG_RETENTION_DAYS ?? 14);
const FLUSH_INTERVAL_MS = 1_000;
const FLUSH_THRESHOLD = 200;
const MAX_BUFFER = 20_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_RE = /^\d{2}\.jsonl$/;
function pad2(n) {
    return String(n).padStart(2, '0');
}
function dayKey(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
const SECRET_KEY_RE = /pass|secret|token|authorization|cookie|otp|pin|cvv|card|iban|apikey|api_key|privatekey|credential|session/i;
const REDACTED = '[redacted]';
const MAX_STRING = 500;
const MAX_DEPTH = 4;
const MAX_KEYS = 40;
function redact(value, depth = 0) {
    if (value === null || value === undefined)
        return value;
    if (typeof value === 'string') {
        return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
    }
    if (typeof value === 'number' || typeof value === 'boolean')
        return value;
    if (typeof value === 'bigint')
        return value.toString();
    if (value instanceof Date)
        return value.toISOString();
    if (depth >= MAX_DEPTH)
        return '[depth]';
    if (Array.isArray(value)) {
        return value.slice(0, 20).map((v) => redact(v, depth + 1));
    }
    if (typeof value === 'object') {
        const out = {};
        let n = 0;
        for (const [k, v] of Object.entries(value)) {
            if (n++ >= MAX_KEYS) {
                out['…'] = '[truncated]';
                break;
            }
            out[k] = SECRET_KEY_RE.test(k) ? REDACTED : redact(v, depth + 1);
        }
        return out;
    }
    return String(value);
}
function redactContext(context) {
    if (!context)
        return undefined;
    const out = redact(context);
    return Object.keys(out).length > 0 ? out : undefined;
}
let buffer = [];
let flushTimer = null;
let flushing = false;
let lastCleanupDay = '';
let droppedSinceReport = 0;
async function flush() {
    if (flushing || buffer.length === 0)
        return;
    flushing = true;
    const batch = buffer;
    buffer = [];
    try {
        const groups = new Map();
        for (const item of batch) {
            const key = `${item.section}/${item.day}/${item.hour}`;
            const arr = groups.get(key);
            if (arr)
                arr.push(item.line);
            else
                groups.set(key, [item.line]);
        }
        for (const [key, lines] of groups) {
            const [section, day, hour] = key.split('/');
            const dir = (0, node_path_1.join)(ROOT, section, day);
            await (0, promises_1.mkdir)(dir, { recursive: true });
            await (0, promises_1.appendFile)((0, node_path_1.join)(dir, `${hour}.jsonl`), lines.join('\n') + '\n', 'utf8');
        }
    }
    catch (e) {
        logger.warn(`App log flush failed: ${e.message}`);
    }
    finally {
        flushing = false;
    }
}
function scheduleFlush() {
    if (buffer.length >= FLUSH_THRESHOLD) {
        void flush();
        return;
    }
    if (flushTimer)
        return;
    flushTimer = setInterval(() => {
        void flush();
        if (buffer.length === 0 && flushTimer && !flushing) {
            clearInterval(flushTimer);
            flushTimer = null;
        }
    }, FLUSH_INTERVAL_MS);
    flushTimer.unref();
}
async function cleanupOldDays(today) {
    if (lastCleanupDay === today)
        return;
    lastCleanupDay = today;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - RETENTION_DAYS);
    const cutoffKey = dayKey(cutoff);
    for (const section of await listSectionFolders()) {
        try {
            const days = await (0, promises_1.readdir)((0, node_path_1.join)(ROOT, section), { withFileTypes: true });
            for (const d of days) {
                if (d.isDirectory() && DAY_RE.test(d.name) && d.name < cutoffKey) {
                    await (0, promises_1.rm)((0, node_path_1.join)(ROOT, section, d.name), { recursive: true, force: true });
                    logger.log(`App log retention: deleted ${section}/${d.name}`);
                }
            }
        }
        catch (e) {
            if (e.code !== 'ENOENT') {
                logger.warn(`App log cleanup failed for ${section}: ${e.message}`);
            }
        }
    }
}
async function listSectionFolders() {
    try {
        const entries = await (0, promises_1.readdir)(ROOT, { withFileTypes: true });
        return entries.filter((e) => e.isDirectory()).map((e) => e.name);
    }
    catch {
        return [];
    }
}
exports.appLog = {
    write(entry) {
        const section = (0, log_sections_1.isKnownSection)(entry.section)
            ? entry.section
            : log_sections_1.GENERAL_SECTION;
        if (buffer.length >= MAX_BUFFER) {
            if (droppedSinceReport === 0) {
                logger.error(`App log buffer full (${MAX_BUFFER}) — dropping entries. Disk stalled or a logging loop is running.`);
            }
            droppedSinceReport++;
            return;
        }
        if (droppedSinceReport > 0) {
            logger.warn(`App log buffer recovered — ${droppedSinceReport} entries were dropped.`);
            droppedSinceReport = 0;
        }
        const now = new Date();
        const day = dayKey(now);
        const safe = {
            ...entry,
            section,
            message: String(entry.message).slice(0, 2_000),
            context: redactContext(entry.context),
            stack: entry.stack?.slice(0, 40),
        };
        buffer.push({
            section,
            day,
            hour: pad2(now.getHours()),
            line: JSON.stringify(safe),
        });
        void cleanupOldDays(day);
        scheduleFlush();
    },
    async flushNow() {
        await flush();
    },
    async listSections() {
        const present = new Set(await listSectionFolders());
        return log_sections_1.LOG_SECTION_IDS.filter((id) => present.has(id));
    },
    async listDays(section) {
        const sections = section ? [section] : await listSectionFolders();
        const days = new Set();
        for (const s of sections) {
            try {
                const entries = await (0, promises_1.readdir)((0, node_path_1.join)(ROOT, s), { withFileTypes: true });
                for (const e of entries) {
                    if (e.isDirectory() && DAY_RE.test(e.name))
                        days.add(e.name);
                }
            }
            catch {
            }
        }
        return [...days].sort().reverse();
    },
    async listHours(day, section) {
        if (!DAY_RE.test(day))
            return [];
        const sections = section ? [section] : await listSectionFolders();
        const hours = new Set();
        for (const s of sections) {
            try {
                const files = await (0, promises_1.readdir)((0, node_path_1.join)(ROOT, s, day));
                for (const f of files)
                    if (HOUR_RE.test(f))
                        hours.add(f.slice(0, 2));
            }
            catch {
            }
        }
        return [...hours].sort().reverse();
    },
    async readEntries(options) {
        const { day, hour, offset, limit } = options;
        if (!DAY_RE.test(day))
            return { entries: [], total: 0 };
        const sections = options.sections?.length
            ? options.sections.filter(log_sections_1.isKnownSection)
            : await listSectionFolders();
        const hours = hour !== undefined ? [pad2(Number(hour))] : null;
        const levels = options.levels?.length ? new Set(options.levels) : null;
        const needle = options.search?.trim().toLowerCase();
        const all = [];
        for (const section of sections) {
            const sectionHours = hours ?? (await this.listHours(day, section));
            for (const h of sectionHours) {
                let content;
                try {
                    content = await (0, promises_1.readFile)((0, node_path_1.join)(ROOT, section, day, `${h}.jsonl`), 'utf8');
                }
                catch {
                    continue;
                }
                for (const line of content.split('\n')) {
                    if (!line)
                        continue;
                    let entry;
                    try {
                        entry = JSON.parse(line);
                    }
                    catch {
                        continue;
                    }
                    if (levels && !levels.has(entry.level))
                        continue;
                    if (options.traceId && entry.traceId !== options.traceId)
                        continue;
                    if (options.code && entry.code !== options.code)
                        continue;
                    if (needle) {
                        const haystack = `${entry.message} ${entry.code} ${entry.op ?? ''} ${entry.route ?? ''}`.toLowerCase();
                        if (!haystack.includes(needle))
                            continue;
                    }
                    all.push(entry);
                }
            }
        }
        all.sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : 0));
        return { entries: all.slice(offset, offset + limit), total: all.length };
    },
    async sizes() {
        const out = [];
        for (const section of await listSectionFolders()) {
            let bytes = 0;
            let files = 0;
            try {
                const days = await (0, promises_1.readdir)((0, node_path_1.join)(ROOT, section), { withFileTypes: true });
                for (const d of days) {
                    if (!d.isDirectory() || !DAY_RE.test(d.name))
                        continue;
                    const hourFiles = await (0, promises_1.readdir)((0, node_path_1.join)(ROOT, section, d.name));
                    for (const f of hourFiles) {
                        if (!HOUR_RE.test(f))
                            continue;
                        const s = await (0, promises_1.stat)((0, node_path_1.join)(ROOT, section, d.name, f));
                        bytes += s.size;
                        files++;
                    }
                }
            }
            catch {
                continue;
            }
            out.push({ section, bytes, files });
        }
        return out.sort((a, b) => b.bytes - a.bytes);
    },
    async purge(opts = {}) {
        buffer = [];
        lastCleanupDay = '';
        const sections = opts.section ? [opts.section] : await listSectionFolders();
        let deleted = 0;
        for (const s of sections) {
            if (!(0, log_sections_1.isKnownSection)(s))
                continue;
            const target = opts.day ? (0, node_path_1.join)(ROOT, s, opts.day) : (0, node_path_1.join)(ROOT, s);
            if (opts.day && !DAY_RE.test(opts.day))
                continue;
            try {
                await (0, promises_1.rm)(target, { recursive: true, force: true });
                deleted++;
            }
            catch (e) {
                logger.warn(`Purge failed for ${target}: ${e.message}`);
            }
        }
        logger.log(`App logs purged: ${deleted} folder(s) [${opts.section ?? 'all sections'}${opts.day ? ` / ${opts.day}` : ''}]`);
        return deleted;
    },
};
//# sourceMappingURL=app-log.js.map