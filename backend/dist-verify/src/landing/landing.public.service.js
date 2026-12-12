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
var LandingPublicService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.LandingPublicService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const geo_service_1 = require("../geo/geo.service");
const app_exception_1 = require("../common/errors/app.exception");
const order_create_service_1 = require("../orders/order-create.service");
const order_items_service_1 = require("../orders/order-items.service");
const catalog_models_1 = require("../catalog/catalog.models");
const catalog_product_service_1 = require("../catalog/catalog.product.service");
const landing_pixels_1 = require("./landing.pixels");
const landing_offers_1 = require("./landing.offers");
const landing_funnel_service_1 = require("./landing.funnel.service");
const store_billing_service_1 = require("../store-billing/store-billing.service");
const landing_guard_service_1 = require("./landing.guard.service");
let LandingPublicService = class LandingPublicService {
    static { LandingPublicService_1 = this; }
    db;
    cache;
    geo;
    orders;
    items;
    storefront;
    funnel;
    guard;
    billing;
    static logger = new common_1.Logger(LandingPublicService_1.name);
    static NS = 'lp';
    static TTL = 6 * 60 * 60;
    static WINDOW_SEC = 60;
    static MAX_PER_PAGE = 120;
    static CLAIM_RETRIES = 3;
    static CLAIM_WAIT_MS = 150;
    constructor(db, cache, geo, orders, items, storefront, funnel, guard, billing) {
        this.db = db;
        this.cache = cache;
        this.geo = geo;
        this.orders = orders;
        this.items = items;
        this.storefront = storefront;
        this.funnel = funnel;
        this.guard = guard;
        this.billing = billing;
    }
    async page(slug) {
        const key = slug.trim().toLowerCase();
        if (!key || key.length > 160)
            return null;
        const v = await this.cache.version(LandingPublicService_1.NS);
        return this.cache.getOrLoad(`cat:lp:v${v}:page:${key}`, LandingPublicService_1.TTL, () => this.compose(key));
    }
    async compose(slug) {
        const row = await this.db.landingPage.findFirst({
            where: { slug, status: 'approved', deletedAt: null },
            include: {
                skus: { orderBy: { sortOrder: 'asc' } },
                product: { select: { varieties: true } },
                country: {
                    select: {
                        id: true,
                        currencyCode: true,
                        currencySymbol: true,
                        phoneCode: true,
                    },
                },
            },
        });
        if (!row)
            return null;
        const locale = row.locale === 'ar' ? catalog_models_1.Locale.ar : catalog_models_1.Locale.en;
        const skuIds = row.skus.map((s) => s.skuId);
        const catalogSkus = skuIds.length
            ? await this.db.productSku.findMany({
                where: { id: { in: skuIds }, deletedAt: null },
                select: {
                    id: true,
                    skuList: { select: { code: true } },
                    varietyKey: true,
                    virtualStock: true,
                    onRequest: true,
                    active: true,
                },
            })
            : [];
        const bySku = new Map(catalogSkus.map((s) => [s.id.toString(), s]));
        const [cities, dialCodes, store] = await Promise.all([
            this.geo.cities(row.countryId),
            this.geo.dialCodes(),
            this.db.merchantStore.findFirst({
                where: {
                    merchantId: row.merchantId,
                    active: true,
                    OR: [{ countryId: row.countryId }, { countryId: null }],
                },
                select: { slug: true, name: true },
            }),
        ]);
        const money = (d) => ({
            amount: d.toFixed(2),
            currencyCode: row.country.currencyCode,
            currencySymbol: row.country.currencySymbol ?? undefined,
        });
        const skus = row.skus
            .map((s) => {
            const cat = bySku.get(s.skuId.toString());
            if (!cat || !cat.active)
                return null;
            return {
                id: s.skuId.toString(),
                code: cat.skuList.code,
                varietyKey: cat.varietyKey,
                selection: (0, catalog_product_service_1.parseVarietyKey)(cat.varietyKey),
                price: money(s.price),
                compareAtPrice: s.compareAtPrice ? money(s.compareAtPrice) : null,
                inStock: cat.onRequest ? true : cat.virtualStock > 0,
                imageIndex: s.imageIndex,
            };
        })
            .filter((s) => s !== null);
        if (!skus.length) {
            LandingPublicService_1.logger.warn(`Landing page ${row.id} (/lp/${slug}) has no sellable SKUs left — serving 404.`);
            return null;
        }
        return {
            id: row.id,
            slug: row.slug,
            template: row.template,
            locale: row.locale,
            merchantName: row.merchantName,
            merchantMark: row.merchantMark,
            theme: row.theme,
            title: row.title,
            badge: row.badge,
            images: row.images,
            varieties: (0, catalog_product_service_1.parseVarieties)(row.product.varieties, locale, LandingPublicService_1.logger),
            skus,
            trust: row.trust,
            payments: row.payments,
            cities: cities.map((c) => (locale === catalog_models_1.Locale.ar ? c.nameAr : c.nameEn)),
            phoneCodes: dialCodes.map((d) => d.phoneCode).filter(Boolean),
            defaultPhoneCode: row.country.phoneCode ?? '',
            reviews: row.reviews ?? null,
            details: row.details,
            editorial: row.editorial ?? null,
            footerHtml: row.footerHtml,
            offerEndsAt: row.offerEndsAt ? row.offerEndsAt.toISOString() : null,
            freeShipping: row.freeShipping,
            flags: row.flags,
            copy: row.copyOverrides ?? null,
            pixels: (0, landing_pixels_1.readPixels)(row.pixels),
            offers: (0, landing_offers_1.readOffers)(row.offers),
            whatsapp: row.whatsapp,
            thankYouMessage: row.thankYouMessage,
            store: store ?? null,
        };
    }
    async submitOrder(input, visitor) {
        await this.rateLimit(input.landingPageId);
        const owner = await this.db.landingPage.findFirst({
            where: { id: input.landingPageId, deletedAt: null },
            select: { merchantId: true, countryId: true },
        });
        let whatsapp = null;
        if (owner) {
            const store = await this.db.merchantStore.findFirst({
                where: { merchantId: owner.merchantId, OR: [{ countryId: owner.countryId }, { countryId: null }] },
                select: { allowedCountries: true, whatsapp: true },
            });
            whatsapp = store?.whatsapp ?? null;
            await this.guard.preflight({ ...visitor, captchaToken: input.captchaToken, deviceId: input.deviceId, fingerprint: input.fingerprint }, {
                merchantId: owner.merchantId,
                pageId: input.landingPageId,
                phoneCode: input.phoneCode,
                phone: input.phone,
                allowedCountries: store?.allowedCountries,
            });
        }
        return this.placeOrder(input, {
            quota: true,
            visitor: { ...visitor, deviceId: input.deviceId, fingerprint: input.fingerprint },
            whatsapp,
        });
    }
    async placeOrder(input, opts = {
        quota: false,
    }) {
        const page = await this.db.landingPage.findFirst({
            where: {
                id: input.landingPageId,
                status: 'approved',
                deletedAt: null,
            },
            select: {
                id: true,
                slug: true,
                merchantId: true,
                market: true,
                countryId: true,
                feeProfileId: true,
                locale: true,
                offers: true,
            },
        });
        if (!page) {
            await this.cache.bumpVersion(LandingPublicService_1.NS);
            this.storefront.publish(['landing:page']);
            throw app_exception_1.AppException.validation('This offer is no longer available.');
        }
        const line = await this.resolveLine(page.id, input.skuCode);
        const total = (0, landing_offers_1.totalFor)(line.price, input.quantity, (0, landing_offers_1.readOffers)(page.offers));
        const type = await this.orderTypeFor(page.market, page.feeProfileId);
        const cityId = await this.resolveCity(page.countryId, input.city, page.locale);
        await this.guard.assertPhoneAllowed(page.merchantId, input.phoneCode, input.phone, opts.visitor ?? null, { quota: opts.quota, whatsapp: opts.whatsapp });
        const claimed = await this.claim(input.idempotencyKey, page.id);
        if (claimed)
            return claimed;
        let created;
        try {
            created = await this.orders.create({
                type,
                merchantId: page.merchantId,
                countryId: page.countryId,
                feeProfileId: page.feeProfileId,
                clientName: input.fullName,
                phoneCode: input.phoneCode,
                phone: input.phone,
                cityId,
                address: input.address,
            }, page.merchantId);
            const orderId = BigInt(created.id);
            await this.items.addItem({ orderId, skuId: line.skuId, kind: 'primary', qty: input.quantity }, page.merchantId);
            await this.items.setPrimaryTotal(orderId, total.toFixed(2), page.merchantId);
            await this.db.$transaction([
                this.db.order.update({
                    where: { id: orderId },
                    data: {
                        landingPageId: page.id,
                        extraJson: input.utm?.length
                            ? Object.fromEntries(input.utm.map((u) => [u.key, u.value]))
                            : undefined,
                    },
                }),
                this.db.landingPage.update({
                    where: { id: page.id },
                    data: {
                        ordersCount: { increment: 1 },
                        lastOrderAt: new Date(),
                    },
                }),
                this.db.landingOrderKey.update({
                    where: { idempotencyKey: input.idempotencyKey },
                    data: { orderId },
                }),
            ]);
            void this.billing.enqueue(page.merchantId, orderId);
        }
        catch (e) {
            await this.db.landingOrderKey
                .delete({ where: { idempotencyKey: input.idempotencyKey } })
                .catch(() => undefined);
            throw e;
        }
        const v = await this.cache.version(LandingPublicService_1.NS);
        await this.cache.del(`cat:lp:v${v}:user:${page.merchantId}`);
        await this.funnel.orderPlaced({ id: page.id, merchantId: page.merchantId }, input.idempotencyKey, BigInt(created.id), total);
        return { ...created, duplicate: false };
    }
    async resolveLine(pageId, code) {
        const rows = await this.db.landingPageSku.findMany({
            where: { landingPageId: pageId },
            select: { skuId: true, price: true },
        });
        if (!rows.length) {
            throw app_exception_1.AppException.validation('This offer is no longer available.');
        }
        const sku = await this.db.productSku.findFirst({
            where: {
                id: { in: rows.map((r) => r.skuId) },
                skuList: { code },
                active: true,
                deletedAt: null,
            },
            select: { id: true },
        });
        if (!sku) {
            throw app_exception_1.AppException.validation('Please choose an available option.');
        }
        const row = rows.find((r) => r.skuId === sku.id);
        return { skuId: row.skuId, price: row.price };
    }
    async orderTypeFor(market, feeProfileId) {
        if (market === 'dropshipping')
            return 'drop_shipping';
        if (!feeProfileId) {
            throw app_exception_1.AppException.validation('This offer is not configured for orders.');
        }
        const profile = await this.db.profileFee.findUnique({
            where: { id: feeProfileId },
            select: { operation: true },
        });
        if (!profile) {
            throw app_exception_1.AppException.validation('This offer is not configured for orders.');
        }
        return profile.operation;
    }
    async resolveCity(countryId, name, locale) {
        const cities = await this.geo.cities(countryId);
        const needle = name.trim().toLowerCase();
        const hit = cities.find((c) => c.nameEn.trim().toLowerCase() === needle ||
            c.nameAr.trim().toLowerCase() === needle);
        if (!hit) {
            LandingPublicService_1.logger.warn(`Landing order rejected: city "${name}" not found in country ${countryId} (locale ${locale})`);
            throw app_exception_1.AppException.validation('Please choose your city from the list.');
        }
        return hit.id;
    }
    async claim(key, pageId) {
        try {
            await this.db.landingOrderKey.create({
                data: { idempotencyKey: key, landingPageId: pageId },
            });
            return null;
        }
        catch (e) {
            if (!(e instanceof generated_1.Prisma.PrismaClientKnownRequestError) ||
                e.code !== 'P2002') {
                throw e;
            }
        }
        for (let i = 0; i < LandingPublicService_1.CLAIM_RETRIES; i++) {
            const row = await this.db.landingOrderKey.findUnique({
                where: { idempotencyKey: key },
                select: { orderId: true },
            });
            if (!row)
                return this.claim(key, pageId);
            if (row.orderId) {
                return { id: row.orderId.toString(), duplicate: true };
            }
            await new Promise((r) => setTimeout(r, LandingPublicService_1.CLAIM_WAIT_MS));
        }
        throw app_exception_1.AppException.conflict('Your order is already being placed. Give it a moment before trying again.');
    }
    async rateLimit(pageId) {
        const window = LandingPublicService_1.WINDOW_SEC;
        const bucket = Math.floor(Date.now() / 1000 / window);
        const byPage = await this.cache.incrWindow(`rl:lp:page:${pageId}:${bucket}`, window);
        if (byPage > LandingPublicService_1.MAX_PER_PAGE) {
            LandingPublicService_1.logger.warn(`Landing page flooded: page=${pageId} (${byPage} in ${window}s)`);
            throw app_exception_1.AppException.validation('This page is very busy right now. Please try again shortly.');
        }
    }
};
exports.LandingPublicService = LandingPublicService;
exports.LandingPublicService = LandingPublicService = LandingPublicService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        geo_service_1.GeoService,
        order_create_service_1.OrderCreateService,
        order_items_service_1.OrderItemsService,
        storefront_publisher_service_1.StorefrontPublisherService,
        landing_funnel_service_1.LandingFunnelService,
        landing_guard_service_1.LandingGuardService,
        store_billing_service_1.StoreBillingService])
], LandingPublicService);
//# sourceMappingURL=landing.public.service.js.map