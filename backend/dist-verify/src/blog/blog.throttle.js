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
var BlogThrottleService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BlogPublicGuard = exports.BlogThrottleService = exports.BlogLimit = exports.BLOG_LIMIT_KEY = void 0;
exports.isInternalCaller = isInternalCaller;
const node_crypto_1 = require("node:crypto");
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const graphql_1 = require("@nestjs/graphql");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const error_codes_1 = require("../common/errors/error-codes");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
exports.BLOG_LIMIT_KEY = 'blog_rate_limit';
const BlogLimit = (bucket, perMinute) => (0, common_1.SetMetadata)(exports.BLOG_LIMIT_KEY, { bucket, perMinute });
exports.BlogLimit = BlogLimit;
function isInternalCaller(headers) {
    const secret = process.env.BLOG_INTERNAL_TOKEN;
    const got = headers['x-blog-internal'];
    if (!secret || typeof got !== 'string' || got.length !== secret.length)
        return false;
    return (0, node_crypto_1.timingSafeEqual)(Buffer.from(got), Buffer.from(secret));
}
let BlogThrottleService = BlogThrottleService_1 = class BlogThrottleService {
    cache;
    logger = new common_1.Logger(BlogThrottleService_1.name);
    constructor(cache) {
        this.cache = cache;
    }
    async allow(bucket, ip, perMinute) {
        if (!ip)
            return true;
        const minute = Math.floor(Date.now() / 60_000);
        const n = await this.cache.incrWindow(`rl:blog:${bucket}:${ip}:${minute}`, 61);
        if (n > perMinute) {
            if (n === perMinute + 1)
                this.logger.warn(`Blog rate limit: bucket=${bucket} ip=${ip}`);
            return false;
        }
        return true;
    }
};
exports.BlogThrottleService = BlogThrottleService;
exports.BlogThrottleService = BlogThrottleService = BlogThrottleService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [cache_service_1.CacheService])
], BlogThrottleService);
let BlogPublicGuard = class BlogPublicGuard {
    reflector;
    throttle;
    constructor(reflector, throttle) {
        this.reflector = reflector;
        this.throttle = throttle;
    }
    async canActivate(context) {
        const cfg = this.reflector.get(exports.BLOG_LIMIT_KEY, context.getHandler());
        if (!cfg)
            return true;
        const req = graphql_1.GqlExecutionContext.create(context).getContext().req;
        if (!req || isInternalCaller(req.headers))
            return true;
        const { ip } = (0, current_user_decorator_1.requestMeta)(req);
        if (!(await this.throttle.allow(cfg.bucket, ip, cfg.perMinute))) {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.RATE_LIMITED, 'Too many requests — slow down and try again in a minute.');
        }
        return true;
    }
};
exports.BlogPublicGuard = BlogPublicGuard;
exports.BlogPublicGuard = BlogPublicGuard = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [core_1.Reflector,
        BlogThrottleService])
], BlogPublicGuard);
//# sourceMappingURL=blog.throttle.js.map