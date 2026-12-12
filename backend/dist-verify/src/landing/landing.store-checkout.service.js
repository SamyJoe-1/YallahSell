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
Object.defineProperty(exports, "__esModule", { value: true });
exports.LandingStoreCheckoutService = void 0;
const landing_store_service_1 = require("./landing.store.service");
const node_crypto_1 = require("node:crypto");
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const order_create_service_1 = require("../orders/order-create.service");
const order_items_service_1 = require("../orders/order-items.service");
const landing_public_service_1 = require("./landing.public.service");
const landing_funnel_service_1 = require("./landing.funnel.service");
const store_billing_service_1 = require("../store-billing/store-billing.service");
const landing_guard_service_1 = require("./landing.guard.service");
const landing_offers_1 = require("./landing.offers");
let LandingStoreCheckoutService = class LandingStoreCheckoutService {
    db;
    cache;
    orders;
    items;
    pub;
    funnel;
    guard;
    billing;
    constructor(db, cache, orders, items, pub, funnel, guard, billing) {
        this.db = db;
        this.cache = cache;
        this.orders = orders;
        this.items = items;
        this.pub = pub;
        this.funnel = funnel;
        this.guard = guard;
        this.billing = billing;
    }
    async submit(input, visitor) {
        const store = await this.db.merchantStore.findFirst({
            where: { slug: input.storeSlug.trim().toLowerCase(), active: true },
            select: { slug: true, merchantId: true, countryId: true, allowedCountries: true, whatsapp: true },
        });
        if (!store)
            throw app_exception_1.AppException.validation('This store is not available.');
        await this.pub.rateLimit(input.items[0].landingPageId);
        const who = {
            ...visitor,
            captchaToken: input.captchaToken,
            deviceId: input.deviceId,
            fingerprint: input.fingerprint,
        };
        await this.guard.preflight(who, {
            merchantId: store.merchantId,
            pageId: input.items[0].landingPageId,
            phoneCode: input.phoneCode,
            phone: input.phone,
            allowedCountries: store.allowedCountries,
        });
        const ids = [...new Set(input.items.map((i) => i.landingPageId))];
        const pages = await this.db.landingPage.findMany({
            where: {
                id: { in: ids },
                merchantId: store.merchantId,
                ...(store.countryId ? { countryId: store.countryId } : {}),
                ...(0, landing_store_service_1.visibleInStore)(store.merchantId),
                status: 'approved',
                deletedAt: null,
            },
            select: {
                id: true,
                countryId: true,
                market: true,
                feeProfileId: true,
                locale: true,
                offers: true,
                country: { select: { currencyCode: true } },
            },
        });
        const byId = new Map(pages.map((p) => [p.id, p]));
        if (pages.length !== ids.length) {
            throw app_exception_1.AppException.validation('One of the products in your cart is no longer available. Please remove it and try again.');
        }
        const countries = new Set(pages.map((p) => p.countryId));
        if (countries.size !== 1) {
            throw app_exception_1.AppException.validation('Your cart has products from different countries.');
        }
        const first = pages[0];
        const cityId = await this.pub.resolveCity(first.countryId, input.city, first.locale);
        const lines = [];
        for (const it of input.items) {
            const page = byId.get(it.landingPageId);
            const line = await this.pub.resolveLine(page.id, it.skuCode);
            lines.push({
                pageId: page.id,
                skuId: line.skuId,
                qty: it.quantity,
                total: (0, landing_offers_1.totalFor)(line.price, it.quantity, (0, landing_offers_1.readOffers)(page.offers)),
                group: `${page.market}|${page.feeProfileId ?? ''}`,
            });
        }
        await this.guard.assertPhoneAllowed(store.merchantId, input.phoneCode, input.phone, who, {
            quota: true,
            whatsapp: store.whatsapp,
        });
        const groups = new Map();
        for (const l of lines)
            groups.set(l.group, [...(groups.get(l.group) ?? []), l]);
        const orderIds = [];
        let allDuplicate = true;
        let grand = new generated_1.Prisma.Decimal(0);
        for (const [group, groupLines] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
            const page = byId.get(groupLines[0].pageId);
            const total = groupLines.reduce((s, l) => s.add(l.total), new generated_1.Prisma.Decimal(0));
            grand = grand.add(total);
            const key = groups.size === 1 ? input.idempotencyKey : derivedKey(input.idempotencyKey, group);
            const claimed = await this.pub.claim(key, page.id);
            if (claimed) {
                orderIds.push(claimed.id);
                continue;
            }
            allDuplicate = false;
            try {
                const type = await this.pub.orderTypeFor(page.market, page.feeProfileId);
                const created = await this.orders.create({
                    type,
                    merchantId: store.merchantId,
                    countryId: page.countryId,
                    feeProfileId: page.feeProfileId,
                    clientName: input.fullName,
                    phoneCode: input.phoneCode,
                    phone: input.phone,
                    cityId,
                    address: input.address,
                }, store.merchantId);
                const orderId = BigInt(created.id);
                for (const l of groupLines) {
                    await this.items.addItem({ orderId, skuId: l.skuId, kind: 'primary', qty: l.qty }, store.merchantId);
                }
                await this.items.setPrimaryTotal(orderId, total.toFixed(2), store.merchantId);
                const utm = input.utm?.length
                    ? Object.fromEntries(input.utm.map((u) => [u.key, u.value]))
                    : {};
                await this.db.$transaction([
                    this.db.order.update({
                        where: { id: orderId },
                        data: {
                            landingPageId: page.id,
                            extraJson: {
                                ...utm,
                                source: 'store',
                                store: store.slug,
                                pages: groupLines.map((l) => l.pageId),
                            },
                        },
                    }),
                    ...[...new Set(groupLines.map((l) => l.pageId))].map((pid) => this.db.landingPage.update({
                        where: { id: pid },
                        data: { ordersCount: { increment: 1 }, lastOrderAt: new Date() },
                    })),
                    this.db.landingOrderKey.update({
                        where: { idempotencyKey: key },
                        data: { orderId },
                    }),
                ]);
                orderIds.push(created.id);
                void this.billing.enqueue(store.merchantId, orderId);
                const perPage = new Map();
                for (const l of groupLines) {
                    perPage.set(l.pageId, (perPage.get(l.pageId) ?? new generated_1.Prisma.Decimal(0)).add(l.total));
                }
                for (const [pid, rev] of perPage) {
                    await this.funnel.orderPlaced({ id: pid, merchantId: store.merchantId }, key, orderId, rev);
                }
            }
            catch (e) {
                await this.db.landingOrderKey.delete({ where: { idempotencyKey: key } }).catch(() => undefined);
                throw e;
            }
        }
        const v = await this.cache.version('lp');
        await this.cache.del(`cat:lp:v${v}:user:${store.merchantId}`);
        return {
            orderIds,
            total: grand.toFixed(2),
            currencyCode: first.country.currencyCode,
            duplicate: allDuplicate,
        };
    }
};
exports.LandingStoreCheckoutService = LandingStoreCheckoutService;
exports.LandingStoreCheckoutService = LandingStoreCheckoutService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        order_create_service_1.OrderCreateService,
        order_items_service_1.OrderItemsService,
        landing_public_service_1.LandingPublicService,
        landing_funnel_service_1.LandingFunnelService,
        landing_guard_service_1.LandingGuardService,
        store_billing_service_1.StoreBillingService])
], LandingStoreCheckoutService);
function derivedKey(key, group) {
    const h = (0, node_crypto_1.createHash)('sha256').update(`${key}|${group}`).digest('hex');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
//# sourceMappingURL=landing.store-checkout.service.js.map