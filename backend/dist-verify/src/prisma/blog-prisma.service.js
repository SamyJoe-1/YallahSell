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
var BlogPrismaService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BlogPrismaService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const adapter_mariadb_1 = require("@prisma/adapter-mariadb");
const generated_1 = require("./blog/generated");
const perf_log_1 = require("../perf/perf-log");
let BlogPrismaService = class BlogPrismaService extends generated_1.PrismaClient {
    static { BlogPrismaService_1 = this; }
    static logger = new common_1.Logger(BlogPrismaService_1.name);
    static resolveUrl(blogUrl, mainUrl) {
        if (blogUrl)
            return new URL(blogUrl);
        const u = new URL(mainUrl || 'mysql://invalid@127.0.0.1:3306/_unset');
        u.pathname = '/yallahsell_blog';
        return u;
    }
    constructor(config) {
        const url = BlogPrismaService_1.resolveUrl(process.env.BLOG_DATABASE_URL, config.get('databaseUrl') ?? '');
        const host = url.hostname === 'localhost' ? '127.0.0.1' : url.hostname;
        super({
            adapter: new adapter_mariadb_1.PrismaMariaDb({
                host,
                port: url.port ? Number(url.port) : 3306,
                user: decodeURIComponent(url.username),
                password: decodeURIComponent(url.password),
                database: decodeURIComponent(url.pathname.replace(/^\//, '')),
                allowPublicKeyRetrieval: true,
                connectionLimit: 12,
                timezone: 'Etc/UTC',
            }),
            log: [{ emit: 'event', level: 'query' }],
        });
    }
    async onModuleInit() {
        this.$on('query', (e) => {
            perf_log_1.perfContext.recordQuery(`[blog] ${e.query}`, e.duration);
        });
        try {
            await this.$connect();
            BlogPrismaService_1.logger.log('Blog Prisma connected');
        }
        catch (e) {
            BlogPrismaService_1.logger.error(`Blog database unavailable — blog queries will fail: ${e.message}`);
        }
    }
    async onModuleDestroy() {
        await this.$disconnect();
    }
};
exports.BlogPrismaService = BlogPrismaService;
exports.BlogPrismaService = BlogPrismaService = BlogPrismaService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], BlogPrismaService);
//# sourceMappingURL=blog-prisma.service.js.map