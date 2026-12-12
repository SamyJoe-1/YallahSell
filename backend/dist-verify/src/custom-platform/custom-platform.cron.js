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
var CustomPlatformCron_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CustomPlatformCron = void 0;
exports.cairoNow = cairoNow;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const custom_platform_service_1 = require("./custom-platform.service");
const ZONE = 'Africa/Cairo';
const PUSH_HOUR = 6;
function cairoNow(d = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(d);
    const get = (t) => parts.find((p) => p.type === t)?.value ?? '';
    return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}
let CustomPlatformCron = class CustomPlatformCron {
    static { CustomPlatformCron_1 = this; }
    db;
    platforms;
    logger = new common_1.Logger(CustomPlatformCron_1.name);
    static TICK_MS = 5 * 60_000;
    timer;
    running = false;
    constructor(db, platforms) {
        this.db = db;
        this.platforms = platforms;
    }
    onModuleInit() {
        this.timer = setInterval(() => void this.tick(), CustomPlatformCron_1.TICK_MS);
        this.timer.unref();
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
    }
    async tick() {
        if (this.running)
            return;
        const { day, hour } = cairoNow();
        if (hour < PUSH_HOUR)
            return;
        this.running = true;
        try {
            const due = await this.db.$queryRaw `
        SELECT f.id FROM custom_platform_feeds f
          JOIN custom_platforms p ON p.id = f.platform_id AND p.deleted_at IS NULL
         WHERE f.enabled = 1 AND f.kind = 'products'
           AND (f.last_cron_day IS NULL OR f.last_cron_day < ${day})`;
            for (const { id } of due) {
                const claimed = await this.db.$executeRaw `
          UPDATE custom_platform_feeds SET last_cron_day = ${day}
           WHERE id = ${id} AND enabled = 1 AND (last_cron_day IS NULL OR last_cron_day < ${day})`;
                if (claimed === 0)
                    continue;
                try {
                    await this.platforms.pushAll(Number(id));
                }
                catch (e) {
                    this.logger.error(`custom platform feed ${id} push crashed: ${e.message}`);
                }
            }
            await this.db.$executeRaw `
        DELETE pl FROM custom_platform_run_payloads pl
          JOIN custom_platform_runs r ON r.id = pl.run_id
         WHERE r.created_at < NOW() - INTERVAL 90 DAY`;
            await this.db.$executeRaw `
        DELETE FROM custom_platform_runs WHERE created_at < NOW() - INTERVAL 90 DAY LIMIT 5000`;
        }
        catch (e) {
            this.logger.error(`custom platform cron tick failed: ${e.message}`);
        }
        finally {
            this.running = false;
        }
    }
};
exports.CustomPlatformCron = CustomPlatformCron;
exports.CustomPlatformCron = CustomPlatformCron = CustomPlatformCron_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        custom_platform_service_1.CustomPlatformService])
], CustomPlatformCron);
//# sourceMappingURL=custom-platform.cron.js.map