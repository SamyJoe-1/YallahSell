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
var BlogSchedulerService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BlogSchedulerService = void 0;
const common_1 = require("@nestjs/common");
const cache_service_1 = require("../cache/cache.service");
const blog_admin_service_1 = require("./blog.admin.service");
let BlogSchedulerService = BlogSchedulerService_1 = class BlogSchedulerService {
    cache;
    admin;
    logger = new common_1.Logger(BlogSchedulerService_1.name);
    timer;
    constructor(cache, admin) {
        this.cache = cache;
        this.admin = admin;
    }
    onModuleInit() {
        if (process.env.NODE_ENV === 'test')
            return;
        this.timer = setInterval(() => void this.tick(), 60_000);
        this.timer.unref();
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
    }
    async tick() {
        try {
            const minute = Math.floor(Date.now() / 60_000);
            if (!(await this.cache.setNx(`blog:sched:${minute}`, '1', 50)))
                return;
            const n = await this.admin.publishDue();
            if (n)
                this.logger.log(`Published ${n} scheduled blog post(s)`);
        }
        catch (e) {
            this.logger.error(`Blog scheduler tick failed: ${e.message}`);
        }
    }
};
exports.BlogSchedulerService = BlogSchedulerService;
exports.BlogSchedulerService = BlogSchedulerService = BlogSchedulerService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [cache_service_1.CacheService,
        blog_admin_service_1.BlogAdminService])
], BlogSchedulerService);
//# sourceMappingURL=blog.scheduler.service.js.map