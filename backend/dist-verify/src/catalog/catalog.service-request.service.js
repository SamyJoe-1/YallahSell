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
var CatalogServiceRequestService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CatalogServiceRequestService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
let CatalogServiceRequestService = class CatalogServiceRequestService {
    static { CatalogServiceRequestService_1 = this; }
    db;
    cache;
    logger = new common_1.Logger(CatalogServiceRequestService_1.name);
    static DEDUPE_MINUTES = 10;
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    async submit(input, userId) {
        if (!input.wantsLogistics && !input.wantsCallcenter) {
            throw new common_1.BadRequestException('Select at least one service (logistics or call centre).');
        }
        const phone = normalizePhone(input.phone);
        const product = input.productSlug
            ? await this.db.product.findFirst({
                where: { slug: input.productSlug, deletedAt: null },
                select: { id: true },
            })
            : null;
        const country = input.countryCode
            ? await this.db.country.findFirst({
                where: { code: input.countryCode.toLowerCase(), deletedAt: null },
                select: { id: true },
            })
            : null;
        const since = new Date(Date.now() - CatalogServiceRequestService_1.DEDUPE_MINUTES * 60_000);
        const existing = await this.db.serviceRequest.findFirst({
            where: {
                phone,
                productId: product?.id ?? null,
                createdAt: { gte: since },
                deletedAt: null,
            },
            select: { id: true },
            orderBy: { id: 'desc' },
        });
        if (existing) {
            return { id: String(existing.id), duplicate: true };
        }
        const row = await this.db.serviceRequest.create({
            data: {
                productId: product?.id ?? null,
                countryId: country?.id ?? null,
                userId,
                name: input.name.trim(),
                phone,
                email: input.email?.trim() || null,
                wantsLogistics: input.wantsLogistics,
                wantsCallcenter: input.wantsCallcenter,
                note: input.note?.trim() || null,
                locale: input.locale ?? 'en',
                source: 'product_page',
            },
            select: { id: true },
        });
        this.logger.log(`service_request #${row.id} (product=${product?.id ?? 'none'}, user=${userId ?? 'guest'})`);
        await this.cache.bumpVersion('admincount');
        return { id: String(row.id), duplicate: false };
    }
};
exports.CatalogServiceRequestService = CatalogServiceRequestService;
exports.CatalogServiceRequestService = CatalogServiceRequestService = CatalogServiceRequestService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], CatalogServiceRequestService);
function normalizePhone(raw) {
    const trimmed = raw.trim();
    const plus = trimmed.startsWith('+');
    const digits = trimmed.replace(/\D+/g, '');
    return (plus ? '+' : '') + digits;
}
//# sourceMappingURL=catalog.service-request.service.js.map