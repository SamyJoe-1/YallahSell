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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var QsSettingsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.QsSettingsService = void 0;
const common_1 = require("@nestjs/common");
const app_exception_1 = require("../common/errors/app.exception");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const qs_order_mover_1 = require("./qs-order-mover");
const truthy = (v) => v === true || Number(v) === 1;
let QsSettingsService = QsSettingsService_1 = class QsSettingsService {
    db;
    mover;
    logger = new common_1.Logger(QsSettingsService_1.name);
    constructor(db, mover) {
        this.db = db;
        this.mover = mover;
    }
    async row() {
        const rows = await this.db.$queryRaw `
      SELECT enabled, cron_enabled, cron_interval_min, max_push_attempts,
             system_actor_id, status_map_json, last_cron_at, last_cron_summary
        FROM qs_settings WHERE id = 1`;
        if (!rows[0]) {
            throw app_exception_1.AppException.conflict('QS Integration is not installed — run the 066 catalog migration.');
        }
        return rows[0];
    }
    async get() {
        const r = await this.row();
        let statusMap = null;
        if (r.status_map_json) {
            try {
                statusMap =
                    typeof r.status_map_json === 'string'
                        ? JSON.parse(r.status_map_json)
                        : r.status_map_json;
            }
            catch {
                statusMap = null;
            }
        }
        return {
            enabled: truthy(r.enabled),
            cronEnabled: truthy(r.cron_enabled),
            cronIntervalMin: Number(r.cron_interval_min),
            maxPushAttempts: Number(r.max_push_attempts),
            systemActorId: r.system_actor_id === null ? null : BigInt(r.system_actor_id),
            statusMap,
            lastCronAt: r.last_cron_at,
            lastCronSummary: r.last_cron_summary,
        };
    }
    async update(patch, actorId) {
        const sets = [];
        const args = [];
        const add = (col, v) => {
            sets.push(`${col} = ?`);
            args.push(v);
        };
        if (patch.cronEnabled !== undefined)
            add('cron_enabled', patch.cronEnabled ? 1 : 0);
        if (patch.cronIntervalMin !== undefined)
            add('cron_interval_min', patch.cronIntervalMin);
        if (patch.maxPushAttempts !== undefined)
            add('max_push_attempts', patch.maxPushAttempts);
        if (patch.systemActorId !== undefined)
            add('system_actor_id', patch.systemActorId);
        if (patch.statusMap !== undefined) {
            add('status_map_json', patch.statusMap ? JSON.stringify(patch.statusMap) : null);
        }
        if (sets.length > 0) {
            add('updated_by', actorId);
            await this.db.$executeRawUnsafe(`UPDATE qs_settings SET ${sets.join(', ')} WHERE id = 1`, ...args);
        }
        return this.get();
    }
    async setEnabled(on, actorId) {
        if (on) {
            if (!this.mover.wired) {
                throw app_exception_1.AppException.conflict('QS Integration is not integrated with orders yet — it cannot be enabled until the order mover is wired.', { rule: 'qs_not_wired' });
            }
            const s = await this.get();
            if (!s.systemActorId) {
                throw app_exception_1.AppException.validation('Set the system user the cron moves orders as before enabling.');
            }
            const [ok] = await this.db.$queryRaw `
        SELECT COUNT(*) AS n FROM qs_accounts WHERE enabled = 1 AND last_test_ok = 1`;
            if (Number(ok.n) === 0) {
                throw app_exception_1.AppException.validation('Add at least one country account and pass its connection test before enabling.', { rule: 'qs_untested' });
            }
        }
        await this.db.$executeRaw `
      UPDATE qs_settings SET enabled = ${on ? 1 : 0}, updated_by = ${actorId} WHERE id = 1`;
        this.logger.warn(`QS Integration ${on ? 'ENABLED' : 'DISABLED'} by user ${actorId}`);
        return this.get();
    }
    async recordCron(summary) {
        await this.db.$executeRaw `
      UPDATE qs_settings SET last_cron_at = NOW(),
             last_cron_summary = ${summary.slice(0, 500)} WHERE id = 1`;
    }
};
exports.QsSettingsService = QsSettingsService;
exports.QsSettingsService = QsSettingsService = QsSettingsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, common_1.Inject)(qs_order_mover_1.QS_ORDER_MOVER)),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService, Object])
], QsSettingsService);
//# sourceMappingURL=qs-settings.service.js.map