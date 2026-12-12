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
var CatalogPrismaService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CatalogPrismaService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const adapter_mariadb_1 = require("@prisma/adapter-mariadb");
const generated_1 = require("./catalog/generated");
const perf_log_1 = require("../perf/perf-log");
let CatalogPrismaService = class CatalogPrismaService extends generated_1.PrismaClient {
    static { CatalogPrismaService_1 = this; }
    static logger = new common_1.Logger(CatalogPrismaService_1.name);
    constructor(config) {
        const raw = config.get('databaseUrl') ?? '';
        if (!raw) {
            CatalogPrismaService_1.logger.error('DATABASE_URL is not set — the product catalog will be unavailable.');
        }
        const url = new URL(raw || 'mysql://invalid@127.0.0.1:3306/_unset');
        const host = url.hostname === 'localhost' ? '127.0.0.1' : url.hostname;
        super({
            adapter: new adapter_mariadb_1.PrismaMariaDb({
                host,
                port: url.port ? Number(url.port) : 3306,
                user: decodeURIComponent(url.username),
                password: decodeURIComponent(url.password),
                database: decodeURIComponent(url.pathname.replace(/^\//, '')),
                allowPublicKeyRetrieval: true,
                connectionLimit: 20,
                timezone: 'Etc/UTC',
            }),
            log: [{ emit: 'event', level: 'query' }],
        });
    }
    async onModuleInit() {
        this.$on('query', (e) => {
            perf_log_1.perfContext.recordQuery(`[catalog] ${e.query}`, e.duration);
        });
        try {
            await this.$connect();
            CatalogPrismaService_1.logger.log('Catalog Prisma connected');
        }
        catch (e) {
            CatalogPrismaService_1.logger.error(`Catalog database unavailable — catalog queries will fail: ${e.message}`);
        }
    }
    async onModuleDestroy() {
        await this.$disconnect();
    }
};
exports.CatalogPrismaService = CatalogPrismaService;
exports.CatalogPrismaService = CatalogPrismaService = CatalogPrismaService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], CatalogPrismaService);
//# sourceMappingURL=catalog-prisma.service.js.map