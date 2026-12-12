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
var AdminCountService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminCountService = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const cache_service_1 = require("../cache/cache.service");
let AdminCountService = class AdminCountService {
    static { AdminCountService_1 = this; }
    cache;
    logger = new common_1.Logger(AdminCountService_1.name);
    static NS = 'admincount';
    static TTL_SEC = 86_400;
    constructor(cache) {
        this.cache = cache;
    }
    async count(entity, filter, loader) {
        const v = await this.cache.version(AdminCountService_1.NS);
        const digest = (0, node_crypto_1.createHash)('sha1')
            .update(stableStringify(filter))
            .digest('base64url')
            .slice(0, 22);
        const key = `admin:v${v}:count:${entity}:${digest}`;
        return this.cache.getOrLoad(key, AdminCountService_1.TTL_SEC, async () => {
            const started = Date.now();
            const n = await loader();
            const ms = Date.now() - started;
            if (ms > 1000) {
                this.logger.warn(`slow count on ${entity}: ${ms}ms (${n} rows)`);
            }
            return n;
        });
    }
};
exports.AdminCountService = AdminCountService;
exports.AdminCountService = AdminCountService = AdminCountService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [cache_service_1.CacheService])
], AdminCountService);
function stableStringify(value) {
    if (value === null || typeof value !== 'object')
        return JSON.stringify(value) ?? 'null';
    if (Array.isArray(value))
        return `[${value.map(stableStringify).join(',')}]`;
    const entries = Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}
//# sourceMappingURL=admin.count.service.js.map