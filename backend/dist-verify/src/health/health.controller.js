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
Object.defineProperty(exports, "__esModule", { value: true });
exports.HealthController = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
let HealthController = class HealthController {
    prisma;
    catalog;
    cache;
    constructor(prisma, catalog, cache) {
        this.prisma = prisma;
        this.catalog = catalog;
        this.cache = cache;
    }
    liveness() {
        return { status: 'ok' };
    }
    async readiness() {
        const [db, catalogDb] = await Promise.all([
            this.ping(() => this.prisma.$queryRaw `SELECT 1`),
            this.ping(() => this.catalog.$queryRaw `SELECT 1`),
        ]);
        const redis = this.cache.isUp;
        const report = {
            status: db && catalogDb ? 'ready' : 'degraded',
            db,
            catalogDb,
            redis,
        };
        if (report.status !== 'ready')
            throw new common_1.ServiceUnavailableException(report);
        return report;
    }
    async ping(run) {
        try {
            await Promise.race([
                run(),
                new Promise((_, reject) => setTimeout(() => reject(new Error('probe timeout')), 2000).unref()),
            ]);
            return true;
        }
        catch {
            return false;
        }
    }
};
exports.HealthController = HealthController;
__decorate([
    (0, common_1.Get)('health'),
    (0, common_1.Header)('cache-control', 'no-store'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Object)
], HealthController.prototype, "liveness", null);
__decorate([
    (0, common_1.Get)('ready'),
    (0, common_1.Header)('cache-control', 'no-store'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], HealthController.prototype, "readiness", null);
exports.HealthController = HealthController = __decorate([
    (0, common_1.Controller)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], HealthController);
//# sourceMappingURL=health.controller.js.map