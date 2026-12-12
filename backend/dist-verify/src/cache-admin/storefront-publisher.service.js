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
var StorefrontPublisherService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.StorefrontPublisherService = void 0;
const common_1 = require("@nestjs/common");
const next_revalidate_service_1 = require("./next-revalidate.service");
let StorefrontPublisherService = class StorefrontPublisherService {
    static { StorefrontPublisherService_1 = this; }
    next;
    logger = new common_1.Logger(StorefrontPublisherService_1.name);
    static DEBOUNCE_MS = 1_000;
    pending = new Set();
    timer;
    constructor(next) {
        this.next = next;
    }
    onModuleDestroy() {
        if (this.timer)
            clearTimeout(this.timer);
    }
    publish(tags) {
        if (tags.length === 0 || !this.next.configured)
            return;
        for (const t of tags)
            this.pending.add(t);
        if (this.timer)
            return;
        this.timer = setTimeout(() => {
            this.timer = undefined;
            const batch = [...this.pending];
            this.pending.clear();
            void this.next
                .revalidate(batch)
                .then((outcome) => {
                if (!outcome.ok) {
                    this.logger.warn(`Storefront is stale for [${batch.join(', ')}] — ${outcome.detail}`);
                }
            })
                .catch((e) => {
                this.logger.error(`Storefront publish threw: ${e.message}`);
            });
        }, StorefrontPublisherService_1.DEBOUNCE_MS);
        this.timer.unref();
    }
};
exports.StorefrontPublisherService = StorefrontPublisherService;
exports.StorefrontPublisherService = StorefrontPublisherService = StorefrontPublisherService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [next_revalidate_service_1.NextRevalidateService])
], StorefrontPublisherService);
//# sourceMappingURL=storefront-publisher.service.js.map