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
var AuthThrottleService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthThrottleService = void 0;
const common_1 = require("@nestjs/common");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const error_codes_1 = require("../common/errors/error-codes");
let AuthThrottleService = AuthThrottleService_1 = class AuthThrottleService {
    cache;
    logger = new common_1.Logger(AuthThrottleService_1.name);
    constructor(cache) {
        this.cache = cache;
    }
    async hit(bucket, id, limit, windowSec) {
        if (!id)
            return;
        const window = Math.max(1, windowSec);
        const slot = Math.floor(Date.now() / 1000 / window);
        const key = `rl:auth:${bucket}:${id}:${slot}`;
        const count = await this.cache.incrWindow(key, window * 2);
        if (count > limit) {
            this.logger.warn(`auth throttle: ${bucket} over limit for ${id} (${count}/${limit})`);
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.RATE_LIMITED, 'Too many attempts. Please wait a minute and try again.');
        }
    }
    failKey(bucket, id) {
        return `rl:authfail:${bucket}:${id.toLowerCase()}`;
    }
    async tooManyFailures(bucket, id, limit) {
        if (!id)
            return;
        const current = Number((await this.cache.get(this.failKey(bucket, id))) ?? 0);
        if (current >= limit) {
            this.logger.warn(`auth throttle: ${bucket} failure lock for ${id} (${current}/${limit})`);
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.RATE_LIMITED, 'Too many failed attempts. Please wait a few minutes and try again.');
        }
    }
    async recordFailure(bucket, id, windowSec) {
        if (!id)
            return;
        await this.cache.incrWindow(this.failKey(bucket, id), windowSec);
    }
    async clearFailures(bucket, id) {
        if (!id)
            return;
        await this.cache.del(this.failKey(bucket, id));
    }
};
exports.AuthThrottleService = AuthThrottleService;
exports.AuthThrottleService = AuthThrottleService = AuthThrottleService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [cache_service_1.CacheService])
], AuthThrottleService);
//# sourceMappingURL=auth-throttle.service.js.map