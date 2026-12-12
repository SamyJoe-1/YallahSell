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
var SubscriptionsJob_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SubscriptionsJob = void 0;
const common_1 = require("@nestjs/common");
const cache_service_1 = require("../cache/cache.service");
const subscriptions_service_1 = require("./subscriptions.service");
let SubscriptionsJob = class SubscriptionsJob {
    static { SubscriptionsJob_1 = this; }
    subs;
    cache;
    log = new common_1.Logger(SubscriptionsJob_1.name);
    timer;
    first;
    static SLOT = 'asub:daily:slot';
    static SLOT_TTL_S = 20 * 3600;
    static TICK_MS = 3_600_000;
    constructor(subs, cache) {
        this.subs = subs;
        this.cache = cache;
    }
    onModuleInit() {
        this.first = setTimeout(() => void this.tick(), 90_000);
        this.timer = setInterval(() => void this.tick(), SubscriptionsJob_1.TICK_MS);
        this.first.unref();
        this.timer.unref();
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
        if (this.first)
            clearTimeout(this.first);
    }
    async tick() {
        try {
            const got = await this.cache.setNx(SubscriptionsJob_1.SLOT, new Date().toISOString(), SubscriptionsJob_1.SLOT_TTL_S);
            if (!got)
                return;
            const r = await this.subs.runDaily();
            if (r.charges || r.notified)
                this.log.log(`subscriptions: ${JSON.stringify(r)}`);
        }
        catch (e) {
            this.log.error(`subscription run failed: ${e.message}`);
        }
    }
};
exports.SubscriptionsJob = SubscriptionsJob;
exports.SubscriptionsJob = SubscriptionsJob = SubscriptionsJob_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [subscriptions_service_1.SubscriptionsService,
        cache_service_1.CacheService])
], SubscriptionsJob);
//# sourceMappingURL=subscriptions.job.js.map