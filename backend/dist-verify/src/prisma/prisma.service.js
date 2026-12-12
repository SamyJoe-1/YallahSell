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
var PrismaService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PrismaService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const adapter_mariadb_1 = require("@prisma/adapter-mariadb");
const client_1 = require("@prisma/client");
const perf_log_1 = require("../perf/perf-log");
let PrismaService = class PrismaService extends client_1.PrismaClient {
    static { PrismaService_1 = this; }
    static logger = new common_1.Logger(PrismaService_1.name);
    constructor(config) {
        const raw = config.getOrThrow('databaseUrl');
        const url = new URL(raw);
        const host = url.hostname === 'localhost' ? '127.0.0.1' : url.hostname;
        super({
            adapter: new adapter_mariadb_1.PrismaMariaDb({
                host,
                port: url.port ? Number(url.port) : 3306,
                user: decodeURIComponent(url.username),
                password: decodeURIComponent(url.password),
                database: decodeURIComponent(url.pathname.replace(/^\//, '')),
                allowPublicKeyRetrieval: true,
                connectionLimit: 10,
                acquireTimeout: 30000,
            }),
            log: [{ emit: 'event', level: 'query' }],
        });
    }
    async onModuleInit() {
        this.$on('query', (e) => {
            perf_log_1.perfContext.recordQuery(e.query, e.duration);
        });
        await this.$connect();
        PrismaService_1.logger.log('Prisma connected (MySQL via MariaDB adapter)');
    }
    async onModuleDestroy() {
        await this.$disconnect();
    }
};
exports.PrismaService = PrismaService;
exports.PrismaService = PrismaService = PrismaService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], PrismaService);
//# sourceMappingURL=prisma.service.js.map