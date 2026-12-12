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
var IntakePurgeService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.IntakePurgeService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
let IntakePurgeService = class IntakePurgeService {
    static { IntakePurgeService_1 = this; }
    db;
    logger = new common_1.Logger(IntakePurgeService_1.name);
    static SWEEP_MS = 7 * 86_400_000;
    static RETAIN_MS = 7 * 86_400_000;
    timer;
    constructor(db) {
        this.db = db;
    }
    onModuleInit() {
        void this.sweep('startup');
        this.timer = setInterval(() => void this.sweep('interval'), IntakePurgeService_1.SWEEP_MS);
        this.timer.unref();
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
    }
    async sweep(reason) {
        const cutoff = new Date(Date.now() - IntakePurgeService_1.RETAIN_MS);
        try {
            const { count } = await this.db.integrationIntakeJob.deleteMany({
                where: {
                    status: { in: ['done', 'dead'] },
                    updatedAt: { lt: cutoff },
                },
            });
            if (count > 0) {
                this.logger.log(`swept ${count} intake job(s) older than 7d (${reason}).`);
            }
        }
        catch (err) {
            this.logger.error(`intake_job sweep failed (${reason}): ${err.message}`);
        }
    }
};
exports.IntakePurgeService = IntakePurgeService;
exports.IntakePurgeService = IntakePurgeService = IntakePurgeService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService])
], IntakePurgeService);
//# sourceMappingURL=intake-purge.service.js.map