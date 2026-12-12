"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var LogService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.LogService = void 0;
const common_1 = require("@nestjs/common");
const cache_service_1 = require("../cache/cache.service");
const app_log_1 = require("./app-log");
const log_sections_1 = require("./log-sections");
const log_stats_1 = require("./log-stats");
let LogService = class LogService {
    static { LogService_1 = this; }
    cache;
    static COUNTS_TTL_SEC = 30;
    constructor(cache) {
        this.cache = cache;
    }
    onModuleInit() {
        const cache = this.cache;
        log_stats_1.logStats.setSink({
            get available() {
                return cache.isUp;
            },
            incrMany: (key, deltas, ttlSec) => cache.hincrBatch(key, deltas, ttlSec),
            readHash: (key) => cache.hgetall(key),
            drop: (key) => cache.del(key),
        });
    }
    async listSections() {
        const sizes = new Map((await app_log_1.appLog.sizes()).map((s) => [s.section, s]));
        return log_sections_1.LOG_SECTIONS.map((s) => ({
            id: s.id,
            label: s.label,
            description: s.description,
            bytes: sizes.get(s.id)?.bytes ?? 0,
            files: sizes.get(s.id)?.files ?? 0,
        }));
    }
    async stats(day) {
        await app_log_1.appLog.flushNow();
        const [hash, counts] = await Promise.all([
            log_stats_1.logStats.read(day),
            this.levelCounts(day),
        ]);
        const folded = (0, log_stats_1.foldStats)(hash);
        return {
            available: folded.available,
            day,
            total: folded.total,
            sections: folded.sections,
            operations: folded.operations.slice(0, 20),
            routes: folded.routes.slice(0, 20),
            ...counts,
        };
    }
    async levelCounts(day) {
        return this.cache.getOrLoad(`logs:v1:day:${day}:counts`, LogService_1.COUNTS_TTL_SEC, async () => {
            const tally = { error: 0, warn: 0, info: 0 };
            const bySection = new Map();
            let offset = 0;
            const PAGE = 500;
            for (;;) {
                const { entries, total } = await app_log_1.appLog.readEntries({
                    day,
                    offset,
                    limit: PAGE,
                });
                for (const e of entries) {
                    if (!(e.level in tally))
                        continue;
                    tally[e.level]++;
                    let row = bySection.get(e.section);
                    if (!row) {
                        row = { error: 0, warn: 0, info: 0 };
                        bySection.set(e.section, row);
                    }
                    row[e.level]++;
                }
                offset += PAGE;
                if (offset >= total || entries.length === 0)
                    break;
            }
            return {
                errors: tally.error,
                warnings: tally.warn,
                infos: tally.info,
                sectionCounts: [...bySection.entries()].map(([section, r]) => ({
                    section,
                    errors: r.error,
                    warnings: r.warn,
                    infos: r.info,
                })),
            };
        });
    }
    async clear(opts) {
        const deleted = await app_log_1.appLog.purge({
            section: opts.section,
            day: opts.day,
        });
        if (opts.resetStats && opts.day)
            await log_stats_1.logStats.reset(opts.day);
        if (opts.day)
            await this.cache.del(`logs:v1:day:${opts.day}:counts`);
        else {
            await log_stats_1.logStats.flushNow();
        }
        return deleted;
    }
    listDays(section) {
        return app_log_1.appLog.listDays(section);
    }
    listHours(day, section) {
        return app_log_1.appLog.listHours(day, section);
    }
    statsKeyFor(day) {
        return (0, log_stats_1.statsKey)(day);
    }
};
exports.LogService = LogService;
exports.LogService = LogService = LogService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [cache_service_1.CacheService])
], LogService);
//# sourceMappingURL=log.service.js.map