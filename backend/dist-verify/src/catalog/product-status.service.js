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
var ProductStatusService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProductStatusService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const authz_service_1 = require("../authz/authz.service");
const cache_service_1 = require("../cache/cache.service");
const activity_service_1 = require("../activity/activity.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const app_exception_1 = require("../common/errors/app.exception");
const product_status_1 = require("./product-status");
let ProductStatusService = class ProductStatusService {
    static { ProductStatusService_1 = this; }
    db;
    authz;
    cache;
    activity;
    storefront;
    static logger = new common_1.Logger(ProductStatusService_1.name);
    constructor(db, authz, cache, activity, storefront) {
        this.db = db;
        this.authz = authz;
        this.cache = cache;
        this.activity = activity;
        this.storefront = storefront;
    }
    async transitionsFor(productId, userId) {
        const row = await this.db.product.findFirst({
            where: { id: productId, deletedAt: null },
            select: { status: true },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That product does not exist.');
        const status = row.status;
        const held = await this.authz.getEffectivePermissions(userId);
        return {
            status,
            label: product_status_1.LABELS[status],
            transitions: (0, product_status_1.allowedTransitions)(status, held),
        };
    }
    async transition(productId, to, userId, note) {
        if (!(0, product_status_1.isProductStatus)(to)) {
            throw app_exception_1.AppException.validation(`Unknown status "${to}".`);
        }
        const row = await this.db.product.findFirst({
            where: { id: productId, deletedAt: null },
            select: { id: true, status: true, titleEn: true },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That product does not exist.');
        const from = row.status;
        const held = await this.authz.getEffectivePermissions(userId);
        const legal = (0, product_status_1.allowedTransitions)(from, held);
        if (!legal.some((tr) => tr.to === to)) {
            const owner = product_status_1.STATUS_STAGE[from];
            if (!held.has(product_status_1.STAGE_PERMISSION[owner])) {
                throw app_exception_1.AppException.forbidden(`This product is at "${product_status_1.LABELS[from]}" — only ${product_status_1.STAGE_PERMISSION[owner]} can act on it.`);
            }
            throw app_exception_1.AppException.validation(`"${product_status_1.LABELS[from]}" cannot move directly to "${product_status_1.LABELS[to]}".`);
        }
        const affected = await this.db.$executeRawUnsafe(`UPDATE products SET status = ?, updated_at = NOW() WHERE id = ? AND status = ?`, to, productId, from);
        if (affected === 0) {
            throw app_exception_1.AppException.conflict('Someone else changed this product’s status a moment ago. Reload to see where it is now.');
        }
        await Promise.all([
            this.cache.bumpVersion('catalog'),
            this.cache.bumpVersion('admincount'),
            this.cache.bumpVersion('reports'),
            this.cache.bumpVersion('insights'),
            this.cache.bumpVersion('lp'),
            this.cache.bumpVersion('sellcfg'),
        ]);
        this.storefront.publish(['catalog']);
        this.activity.record({
            action: 'product.status_changed',
            entityType: 'product',
            entityId: productId,
            entityLabel: row.titleEn,
            summary: `${row.titleEn}: ${product_status_1.LABELS[from]} → ${product_status_1.LABELS[to]}`,
            actorId: userId,
            diff: {
                status: [from, to],
                ...(note ? { note: [null, note] } : {}),
            },
        });
        ProductStatusService_1.logger.log(`product ${productId}: ${from} → ${to} by user ${userId}`);
        return to;
    }
    async publishDirect(productId, actorId) {
        const row = await this.db.product.findFirst({
            where: { id: productId, deletedAt: null },
            select: { id: true, status: true, titleEn: true },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That product does not exist.');
        const from = row.status;
        const held = await this.authz.getEffectivePermissions(actorId);
        const augmented = new Set(held);
        augmented.add(product_status_1.STAGE_PERMISSION.moderator);
        augmented.add(product_status_1.STAGE_PERMISSION.callcenter);
        augmented.add(product_status_1.STAGE_PERMISSION.admin);
        const legal = (0, product_status_1.allowedTransitions)(from, augmented);
        const target = legal.find((tr) => tr.to === 'accepted_admin');
        if (!target) {
            throw app_exception_1.AppException.validation(`"${product_status_1.LABELS[from]}" cannot be published directly — ` +
                (from === 'accepted_admin'
                    ? 'it is already live.'
                    : from === 'rejected_moderator' ||
                        from === 'rejected_callcenter' ||
                        from === 'rejected_admin'
                        ? 'it was rejected and needs to be reopened for review first.'
                        : 'it cannot reach "Accepted — Live" from its current status.'));
        }
        const affected = await this.db.$executeRawUnsafe(`UPDATE products SET status = ?, updated_at = NOW() WHERE id = ? AND status = ?`, 'accepted_admin', productId, from);
        if (affected === 0) {
            throw app_exception_1.AppException.conflict('Someone else changed this product’s status a moment ago. Reload to see where it is now.');
        }
        await Promise.all([
            this.cache.bumpVersion('catalog'),
            this.cache.bumpVersion('admincount'),
            this.cache.bumpVersion('reports'),
            this.cache.bumpVersion('insights'),
            this.cache.bumpVersion('lp'),
            this.cache.bumpVersion('sellcfg'),
        ]);
        this.storefront.publish(['catalog']);
        this.activity.record({
            action: 'product.status_changed',
            entityType: 'product',
            entityId: productId,
            entityLabel: row.titleEn,
            summary: `${row.titleEn}: Published directly (${product_status_1.LABELS[from]} → ${product_status_1.LABELS['accepted_admin']})`,
            actorId,
            diff: {
                status: [from, 'accepted_admin'],
                directPublish: [null, true],
            },
        });
        ProductStatusService_1.logger.log(`product ${productId}: ${from} → accepted_admin (direct publish) by user ${actorId}`);
        return 'accepted_admin';
    }
    async setAvailability(productId, available, actorId) {
        const row = await this.db.product.findFirst({
            where: { id: productId, deletedAt: null },
            select: { id: true, titleEn: true, availability: true },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That product does not exist.');
        if (row.availability === available)
            return available;
        const affected = await this.db.product.updateMany({
            where: { id: productId, deletedAt: null, availability: row.availability },
            data: { availability: available },
        });
        if (affected.count === 0) {
            throw app_exception_1.AppException.conflict('Someone else changed this product’s visibility a moment ago. Reload to see where it is now.');
        }
        await Promise.all([
            this.cache.bumpVersion('catalog'),
            this.cache.bumpVersion('admincount'),
            this.cache.bumpVersion('reports'),
            this.cache.bumpVersion('insights'),
            this.cache.bumpVersion('lp'),
            this.cache.bumpVersion('sellcfg'),
        ]);
        this.storefront.publish(['catalog']);
        this.activity.record({
            action: 'product.availability_changed',
            entityType: 'product',
            entityId: productId,
            entityLabel: row.titleEn,
            summary: `${row.titleEn}: ${available ? 'shown on' : 'hidden from'} the storefront listings`,
            actorId,
            diff: { availability: [row.availability, available] },
        });
        ProductStatusService_1.logger.log(`product ${productId}: availability ${row.availability} → ${available} by user ${actorId}`);
        return available;
    }
};
exports.ProductStatusService = ProductStatusService;
exports.ProductStatusService = ProductStatusService = ProductStatusService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        authz_service_1.AuthzService,
        cache_service_1.CacheService,
        activity_service_1.ActivityService,
        storefront_publisher_service_1.StorefrontPublisherService])
], ProductStatusService);
//# sourceMappingURL=product-status.service.js.map