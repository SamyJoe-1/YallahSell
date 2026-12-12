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
var SignalsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SignalsService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const authz_service_1 = require("../authz/authz.service");
const signals_types_1 = require("./signals.types");
let SignalsService = class SignalsService {
    static { SignalsService_1 = this; }
    db;
    authz;
    static logger = new common_1.Logger(SignalsService_1.name);
    static SWEEP_MS = 86_400_000;
    timer;
    constructor(db, authz) {
        this.db = db;
        this.authz = authz;
    }
    onModuleInit() {
        const run = () => {
            this.sweep().catch((err) => SignalsService_1.logger.error(`signal sweep failed: ${err.message}`));
        };
        run();
        this.timer = setInterval(run, SignalsService_1.SWEEP_MS);
        this.timer.unref();
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
    }
    async record(section, input, tx) {
        try {
            const db = tx ?? this.db;
            await db.$executeRaw `
        INSERT IGNORE INTO section_signal
          (section, entity_id, label, origin, actor_id, owner_id, item_count)
        VALUES
          (${section}, ${String(input.entityId)}, ${input.label?.slice(0, 191) ?? null},
           ${input.origin}, ${input.actorId ?? null}, ${input.ownerId ?? null},
           ${Math.max(1, input.itemCount ?? 1)})
      `;
        }
        catch (e) {
            SignalsService_1.logger.error(`section signal "${section}" failed to record: ${e.message}`);
        }
    }
    async recordIfExternal(section, actorId, input) {
        try {
            if (actorId != null) {
                const perms = await this.authz.getEffectivePermissions(actorId);
                const isStaff = signals_types_1.SECTION_SPEC[section].staffGrants.some((g) => perms.has(g));
                if (isStaff)
                    return false;
            }
            await this.record(section, { ...input, actorId: actorId ?? null });
            return true;
        }
        catch (e) {
            SignalsService_1.logger.error(`section signal "${section}" gate failed: ${e.message}`);
            return false;
        }
    }
    async badges(userId) {
        const perms = await this.authz.getEffectivePermissions(userId);
        const visible = signals_types_1.SIGNAL_SECTIONS.filter((s) => perms.has(signals_types_1.SECTION_SPEC[s].audience));
        if (visible.length === 0)
            return [];
        const arms = visible.map(() => `
      (SELECT ? AS section, COUNT(*) AS n FROM (
         SELECT 1 FROM section_signal s FORCE INDEX (PRIMARY, idx_signal_window)
          WHERE s.section = ?
            AND s.created_at > (NOW() - INTERVAL ? HOUR)
            AND s.id > COALESCE(
                  (SELECT seen_id FROM section_signal_seen
                    WHERE user_id = ? AND section = ?), 0)
          LIMIT ?
       ) t)`);
        const params = [];
        for (const s of visible) {
            params.push(s, s, signals_types_1.SIGNAL_WINDOW_HOURS, userId, s, signals_types_1.SIGNAL_CAP + 1);
        }
        const rows = await this.db.$queryRawUnsafe(arms.join(' UNION ALL '), ...params);
        const byKey = new Map(rows.map((r) => [r.section, Number(r.n)]));
        return visible.map((section) => {
            const count = byKey.get(section) ?? 0;
            return {
                section,
                count: Math.min(count, signals_types_1.SIGNAL_CAP + 1),
                capped: count > signals_types_1.SIGNAL_CAP,
            };
        });
    }
    async dismiss(userId, section) {
        const perms = await this.authz.getEffectivePermissions(userId);
        if (!perms.has(signals_types_1.SECTION_SPEC[section].audience))
            return false;
        await this.db.$executeRaw `
      INSERT INTO section_signal_seen (user_id, section, seen_id, seen_at)
      SELECT ${userId}, ${section},
             COALESCE((SELECT MAX(id) FROM section_signal), 0),
             NOW()
      ON DUPLICATE KEY UPDATE
        seen_id = GREATEST(seen_id, VALUES(seen_id)),
        seen_at = NOW()
    `;
        return true;
    }
    async sweep(chunk = 5_000) {
        let total = 0;
        for (;;) {
            const n = await this.db.$executeRaw `
        DELETE FROM section_signal
         WHERE created_at < (NOW() - INTERVAL ${signals_types_1.SIGNAL_RETENTION_DAYS} DAY)
         LIMIT ${chunk}
      `;
            total += n;
            if (n < chunk)
                break;
        }
        const orphans = await this.db.$executeRaw `
      DELETE s FROM section_signal_seen s
       WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.id = s.user_id)
    `;
        if (total > 0 || orphans > 0) {
            SignalsService_1.logger.log(`section signal sweep removed ${total} signal row(s) and ` +
                `${orphans} orphaned watermark(s)`);
        }
        return total;
    }
};
exports.SignalsService = SignalsService;
exports.SignalsService = SignalsService = SignalsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        authz_service_1.AuthzService])
], SignalsService);
//# sourceMappingURL=signals.service.js.map