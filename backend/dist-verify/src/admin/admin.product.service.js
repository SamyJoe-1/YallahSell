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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var AdminProductService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminProductService = void 0;
exports.sanitizeDescription = sanitizeDescription;
const common_1 = require("@nestjs/common");
const sanitize_html_1 = __importDefault(require("sanitize-html"));
const generated_1 = require("../prisma/catalog/generated");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const activity_service_1 = require("../activity/activity.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const notifications_service_1 = require("../notifications/notifications.service");
const signals_service_1 = require("../signals/signals.service");
const stock_band_service_1 = require("../notifications/stock-band.service");
const authz_service_1 = require("../authz/authz.service");
const perishable_service_1 = require("../perishable/perishable.service");
const merchant_ref_1 = require("../common/merchant-ref");
const search_query_1 = require("../common/search-query");
const sku_list_store_1 = require("../sku-list/sku-list.store");
const sku_list_math_1 = require("../sku-list/sku-list.math");
const app_exception_1 = require("../common/errors/app.exception");
const product_status_1 = require("../catalog/product-status");
const DESCRIPTION_SANITIZE_OPTIONS = {
    allowedTags: [
        'b',
        'i',
        'u',
        'strong',
        'em',
        'ul',
        'ol',
        'li',
        'br',
        'p',
        'a',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'sup',
        'sub',
        'span',
    ],
    allowedAttributes: { a: ['href'], span: ['style'] },
    allowedStyles: {
        span: {
            color: [/^#[0-9a-f]{3,8}$/i, /^rgba?\((?:[\d.\s]+,){2}[\d.\s]+\)$/i],
            'background-color': [
                /^#[0-9a-f]{3,8}$/i,
                /^rgba?\((?:[\d.\s]+,){2}[\d.\s]+\)$/i,
            ],
        },
    },
    allowedSchemes: ['http', 'https'],
    allowProtocolRelative: false,
};
function sanitizeDescription(raw) {
    return (0, sanitize_html_1.default)(raw, DESCRIPTION_SANITIZE_OPTIONS);
}
let AdminProductService = class AdminProductService {
    static { AdminProductService_1 = this; }
    db;
    cache;
    activity;
    prisma;
    storefront;
    notifications;
    signals;
    stockBands;
    authz;
    perishable;
    logger = new common_1.Logger(AdminProductService_1.name);
    static LOOKUP_TTL = 2_592_000;
    static HEADER_TTL = 86_400;
    constructor(db, cache, activity, prisma, storefront, notifications, signals, stockBands, authz, perishable) {
        this.db = db;
        this.cache = cache;
        this.activity = activity;
        this.prisma = prisma;
        this.storefront = storefront;
        this.notifications = notifications;
        this.signals = signals;
        this.stockBands = stockBands;
        this.authz = authz;
        this.perishable = perishable;
    }
    canSeeMerchantName(viewerId) {
        return viewerId == null
            ? Promise.resolve(false)
            : this.authz.hasAll(viewerId, ['users.viewPii']);
    }
    static ownSkuScope(scopeMerchantId) {
        return scopeMerchantId == null
            ? {}
            : {
                OR: [
                    { merchantId: scopeMerchantId },
                    { ownerSellerId: scopeMerchantId },
                ],
            };
    }
    async form(productId, viewerId) {
        const canViewPii = await this.canSeeMerchantName(viewerId);
        const [lookups, product] = await Promise.all([
            this.lookups(canViewPii),
            productId
                ? this.readProduct(productId, canViewPii)
                : Promise.resolve(undefined),
        ]);
        return { ...lookups, product };
    }
    async searchMerchants(search, limit, viewerId) {
        const canViewPii = await this.canSeeMerchantName(viewerId);
        const q = (search ?? '').trim().slice(0, 80);
        const take = Math.min(Math.max(limit ?? 20, 1), 50);
        const v = await this.cache.version('admincount');
        return this.cache.getOrLoad(`admin:v${v}:prodmerch:${canViewPii ? 'pii' : 'nopii'}:${q.toLowerCase()}:${take}`, 21_600, async () => {
            const found = (0, search_query_1.searchWhere)(q, (tok) => [
                { firstName: { contains: tok } },
                { lastName: { contains: tok } },
                { username: { contains: tok } },
                ...(canViewPii
                    ? [{ email: { contains: tok } }, { phone: { contains: tok } }]
                    : []),
            ], (id) => ({ id }));
            const rows = await this.prisma.user.findMany({
                where: {
                    deletedAt: null,
                    status: 'active',
                    roles: { some: { role: { key: { in: ['merchant', 'agency'] } } } },
                    ...(found ?? {}),
                },
                select: { id: true, username: true },
                orderBy: [{ firstName: 'asc' }, { username: 'asc' }],
                take,
            });
            return rows.map((m) => ({
                id: String(m.id),
                label: (0, merchant_ref_1.merchantRef)(m.id, m.username, canViewPii),
                username: m.username,
            }));
        });
    }
    async lookups(canViewPii) {
        const v = await this.cache.version('admincount');
        return this.cache.getOrLoad(`admin:v${v}:productform:lookups:${canViewPii ? 'pii' : 'nopii'}`, AdminProductService_1.LOOKUP_TTL, async () => {
            const [categories, countries, lanes, merchants, tradersAll] = await Promise.all([
                this.db.category.findMany({
                    where: { deletedAt: null },
                    select: { id: true, nameEn: true },
                    orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
                }),
                this.db.country.findMany({
                    where: { deletedAt: null, active: true },
                    select: {
                        id: true,
                        code: true,
                        nameEn: true,
                        currencyCode: true,
                        currencySymbol: true,
                    },
                    orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
                }),
                this.db.shippingLane.findMany({
                    where: { deletedAt: null, active: true },
                    select: {
                        id: true,
                        fromCountryId: true,
                        toCountryId: true,
                        fromCountry: { select: { code: true } },
                        toCountry: { select: { code: true } },
                    },
                }),
                this.prisma.user.findMany({
                    where: {
                        deletedAt: null,
                        status: 'active',
                        roles: { some: { role: { key: { in: ['merchant', 'agency'] } } } },
                    },
                    select: { id: true, username: true },
                    orderBy: [{ firstName: 'asc' }, { username: 'asc' }],
                    take: 500,
                }),
                this.db.trader.findMany({
                    where: { deletedAt: null, active: true },
                    select: { id: true, name: true, code: true },
                    orderBy: { name: 'asc' },
                }),
            ]);
            return {
                categories: categories.map((c) => ({ id: c.id, label: c.nameEn })),
                countries: countries.map((c) => ({
                    id: c.id,
                    code: c.code,
                    name: c.nameEn,
                    currencyCode: c.currencyCode,
                    currencySymbol: c.currencySymbol ?? undefined,
                })),
                lanes: lanes.map((l) => ({
                    id: l.id,
                    fromCountryId: l.fromCountryId,
                    toCountryId: l.toCountryId,
                    label: `${l.fromCountry.code} → ${l.toCountry.code}`,
                })),
                merchants: merchants.map((m) => ({
                    id: String(m.id),
                    label: (0, merchant_ref_1.merchantRef)(m.id, m.username, canViewPii),
                    username: m.username,
                })),
                traders: tradersAll.map((t) => ({ id: t.id, name: t.name, code: t.code })),
            };
        });
    }
    async readProduct(id, canViewPii) {
        const row = await this.db.product.findFirst({
            where: { id, deletedAt: null },
            include: {
                offers: {
                    where: { deletedAt: null },
                    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    include: {
                        country: { select: { code: true, currencyCode: true } },
                        skus: {
                            where: { deletedAt: null },
                            orderBy: [{ ownerKey: 'asc' }, { varietyKey: 'asc' }],
                            include: { skuList: { select: { code: true } } },
                        },
                    },
                },
                traders: { select: { traderId: true } },
            },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That product does not exist.');
        const money = (d) => d === null ? undefined : d.toFixed(2);
        const merchantNames = await this.merchantNames(row.offers.flatMap((o) => o.skus.map((s) => s.merchantId)), canViewPii);
        const offers = row.offers.map((o) => ({
            id: o.id,
            countryId: o.countryId,
            countryCode: o.country.code,
            currencyCode: o.country.currencyCode,
            shipsFromCountryId: o.shipsFromCountryId,
            defaultTraderPrice: money(o.defaultTraderPrice),
            compareAtPrice: money(o.compareAtPrice),
            deliveryFeeOverride: money(o.deliveryFeeOverride),
            rtoFeeOverride: money(o.rtoFeeOverride),
            callcenterFeeOverride: money(o.callcenterFeeOverride),
            markupMinBp: o.markupMinBp ?? undefined,
            markupMaxBp: o.markupMaxBp ?? undefined,
            active: o.active,
            sortOrder: o.sortOrder,
            skus: o.skus.map((s) => ({
                id: String(s.id),
                code: s.skuList.code,
                varietyKey: s.varietyKey,
                traderPrice: money(s.traderPrice),
                stock: s.stock,
                virtualStock: s.virtualStock,
                shippingLaneId: s.shippingLaneId ?? undefined,
                active: s.active,
                ownerSellerId: s.ownerSellerId === null ? undefined : String(s.ownerSellerId),
                saleType: s.saleType,
                merchantId: s.merchantId === null ? undefined : String(s.merchantId),
                merchantName: s.merchantId === null ? undefined : merchantNames.get(String(s.merchantId)),
                traderId: s.traderId ?? undefined,
            })),
        }));
        const status = row.status;
        return {
            id: row.id,
            titleAr: row.titleAr,
            titleEn: row.titleEn,
            titleRu: row.titleRu,
            slug: row.slug,
            descriptionAr: row.descriptionAr ?? undefined,
            descriptionEn: row.descriptionEn ?? undefined,
            descriptionRu: row.descriptionRu ?? undefined,
            details: row.details ?? undefined,
            varieties: row.varieties ?? undefined,
            keywords: row.keywords ?? undefined,
            categoryId: row.categoryId ?? undefined,
            thumbnail: row.thumbnail ?? undefined,
            images: parseImages(row.images),
            video: row.video ?? undefined,
            badge: row.badge ?? undefined,
            code: row.code ?? undefined,
            price: money(row.price),
            compareAtPrice: money(row.compareAtPrice),
            availability: row.availability,
            isDropshipping: row.isDropshipping,
            isWholesale: row.isWholesale,
            showPrice: row.showPrice,
            showRequest: row.showRequest,
            sortOrder: row.sortOrder,
            status,
            statusLabel: product_status_1.LABELS[status],
            updatedAt: row.updatedAt.toISOString(),
            offers,
            traderIds: (row.traders ?? []).map((pt) => pt.traderId),
        };
    }
    forceMerchantShape(input, merchantId) {
        input.isWholesale = true;
        input.isDropshipping = false;
        input.badge = null;
        const mid = merchantId.toString();
        for (const o of input.offers ?? []) {
            for (const s of o.skus) {
                s.saleType = 'wholesale';
                s.merchantId = mid;
            }
        }
    }
    async save(input, actorId, isMerchant = false, ownerId = actorId) {
        if (isMerchant && ownerId != null) {
            if (input.id && actorId != null && ownerId !== actorId) {
                const [created, hasSku] = await Promise.all([
                    this.db.product.findFirst({
                        where: { id: input.id, deletedAt: null, createdBy: ownerId },
                        select: { id: true },
                    }),
                    this.db.productSku.findFirst({
                        where: { productId: input.id, merchantId: ownerId, deletedAt: null },
                        select: { id: true },
                    }),
                ]);
                if (!created && !hasSku)
                    throw app_exception_1.AppException.notFound('Product not found');
            }
            this.forceMerchantShape(input, ownerId);
        }
        const groups = parseVarietyGroups(input.varieties);
        if (input.details !== undefined && input.details !== null) {
            assertJsonArray(input.details, 'details');
        }
        if (input.keywords !== undefined && input.keywords !== null) {
            assertJsonArray(input.keywords, 'keywords');
        }
        if (!input.categoryId) {
            throw app_exception_1.AppException.validation('A product needs a category.');
        }
        if (!input.isDropshipping && !input.isWholesale) {
            throw app_exception_1.AppException.validation('Pick how this product is sold — Drop-shipping, Wholesale, or both.');
        }
        const offers = input.offers.map((o) => this.prepareOffer(o, groups));
        const skus = offers.flatMap((o) => o.skus.map((s) => ({ ...s, countryId: o.countryId })));
        for (const s of skus) {
            if (s.saleType === 'wholesale' && !input.isWholesale) {
                throw app_exception_1.AppException.validation('There are wholesale SKUs here but the product is not marked Wholesale. Tick Wholesale, or remove those SKUs.');
            }
            if (s.saleType === 'dropshipping' && !input.isDropshipping) {
                throw app_exception_1.AppException.validation('There are drop-shipping SKUs here but the product is not marked Drop-shipping. Tick Drop-shipping, or remove those SKUs.');
            }
            if (s.saleType === 'wholesale' && !s.merchantId) {
                throw app_exception_1.AppException.validation('Every wholesale SKU belongs to a merchant — choose the merchant before adding stock.');
            }
            if (s.saleType === 'dropshipping' && s.merchantId) {
                throw app_exception_1.AppException.validation('A drop-shipping SKU cannot belong to a merchant — that row belongs under Wholesale.');
            }
        }
        const seen = new Set();
        for (const s of skus) {
            if (!s.code)
                continue;
            const scope = `${s.code.toLowerCase()}|${s.saleType}|${s.merchantId ?? 0}`;
            if (seen.has(scope)) {
                throw app_exception_1.AppException.validation(s.saleType === 'wholesale'
                    ? `SKU "${s.code}" is used twice for the same merchant under Wholesale. The same code may be reused for a DIFFERENT merchant or under Drop-shipping, but not twice in one place.`
                    : `SKU "${s.code}" is used twice under Drop-shipping. The same code may be reused under Wholesale, but not twice in one place.`);
            }
            seen.add(scope);
        }
        const countryIds = new Set();
        for (const o of offers) {
            if (countryIds.has(o.countryId)) {
                throw app_exception_1.AppException.validation('The same destination country is listed twice — one offer per market.');
            }
            countryIds.add(o.countryId);
        }
        const before = input.id
            ? await this.db.product.findFirst({
                where: { id: input.id, deletedAt: null },
            })
            : null;
        if (input.id && !before) {
            throw app_exception_1.AppException.notFound('That product does not exist.');
        }
        if (!input.isDropshipping && !input.isWholesale) {
            throw app_exception_1.AppException.validation('Pick how this product is sold — Drop-shipping, Wholesale, or both.');
        }
        if (before && input.updatedAt) {
            const seen = new Date(input.updatedAt).getTime();
            if (Number.isNaN(seen)) {
                throw app_exception_1.AppException.validation('Malformed updatedAt token.');
            }
            if (Math.floor(seen / 1000) !== Math.floor(before.updatedAt.getTime() / 1000)) {
                throw app_exception_1.AppException.conflict('This product was changed by someone else while you were editing. Reload to see their version before saving yours.');
            }
        }
        const slug = await this.uniqueSlug(input.slug?.trim() || input.titleEn, input.id);
        const data = {
            titleAr: input.titleAr.trim(),
            titleEn: input.titleEn.trim(),
            titleRu: input.titleRu.trim(),
            slug,
            descriptionAr: input.descriptionAr ? sanitizeDescription(input.descriptionAr) : null,
            descriptionEn: input.descriptionEn ? sanitizeDescription(input.descriptionEn) : null,
            descriptionRu: input.descriptionRu ? sanitizeDescription(input.descriptionRu) : null,
            details: input.details ?? null,
            varieties: input.varieties ?? null,
            keywords: input.keywords ?? null,
            categoryId: input.categoryId ?? null,
            thumbnail: input.thumbnail ?? null,
            images: input.images.length ? JSON.stringify(input.images) : null,
            video: input.video ?? null,
            badge: input.badge ?? null,
            code: input.code ?? null,
            availability: input.availability,
            isDropshipping: input.isDropshipping,
            isWholesale: input.isWholesale,
            sortOrder: input.sortOrder,
            ...(isMerchant && input.id
                ? { status: 'moderator_approval' }
                : {}),
        };
        const productId = await this.db.$transaction(async (tx) => {
            const product = input.id
                ? await tx.product.update({ where: { id: input.id }, data })
                : await tx.product.create({ data: { ...data, createdBy: ownerId ?? actorId } });
            for (const [i, offer] of offers.entries()) {
                await this.writeOffer(tx, product.id, offer, i, data.titleEn);
            }
            if (offers.length > 0) {
                await tx.productCountryOffer.updateMany({
                    where: {
                        productId: product.id,
                        deletedAt: null,
                        countryId: { notIn: [...countryIds] },
                    },
                    data: { active: false },
                });
            }
            await this.syncTopLevelPrice(tx, product.id);
            await this.assertSaleTypeChangeSafe(tx, before, product.id, input);
            if (input.traderIds !== undefined) {
                const incoming = [...new Set(input.traderIds)];
                await tx.productTrader.deleteMany({
                    where: {
                        productId: product.id,
                        traderId: { notIn: incoming },
                    },
                });
                if (incoming.length > 0) {
                    await tx.productTrader.createMany({
                        data: incoming.map((traderId) => ({
                            productId: product.id,
                            traderId,
                        })),
                        skipDuplicates: true,
                    });
                }
            }
            return product.id;
        }, { timeout: 20_000 });
        await this.invalidate();
        this.activity.record({
            action: input.id ? 'product.updated' : 'product.created',
            entityType: 'product',
            entityId: productId,
            entityLabel: data.titleEn,
            summary: `${input.id ? 'Updated' : 'Created'} product ${data.titleEn} (${offers.length} market${offers.length === 1 ? '' : 's'})`,
            actorId,
            diff: this.diff(before, data),
        });
        if (!input.id) {
            void this.notifications.emit({
                type: 'product.created',
                entityType: 'product',
                entityId: productId,
                title: `New product · ${data.titleEn}`,
                body: `${offers.length} market${offers.length === 1 ? '' : 's'} · pending approval`,
                data: { productId, markets: offers.length },
                actorId,
            });
            if (isMerchant) {
                void this.signals.record('product', {
                    entityId: productId,
                    label: data.titleEn,
                    origin: 'merchant',
                    actorId,
                    ownerId: ownerId ?? actorId,
                });
            }
        }
        return productId;
    }
    async header(id) {
        const v = await this.cache.version('admincount');
        return this.cache.getOrLoad(`admin:v${v}:product:${id}:header`, AdminProductService_1.HEADER_TTL, async () => {
            const row = await this.db.product.findFirst({
                where: { id, deletedAt: null },
                select: {
                    id: true,
                    titleEn: true,
                    titleAr: true,
                    slug: true,
                    thumbnail: true,
                    status: true,
                    availability: true,
                    isDropshipping: true,
                    isWholesale: true,
                    perishable: true,
                    price: true,
                    createdAt: true,
                    updatedAt: true,
                    category: { select: { nameEn: true } },
                    offers: {
                        where: { deletedAt: null, active: true },
                        orderBy: [{ sortOrder: 'asc' }, { countryId: 'asc' }],
                        select: {
                            skuCount: true,
                            availableUnits: true,
                            country: {
                                select: { currencyCode: true, currencySymbol: true },
                            },
                        },
                    },
                },
            });
            if (!row)
                throw app_exception_1.AppException.notFound('That product does not exist.');
            const skuCount = row.offers.reduce((n, o) => n + o.skuCount, 0);
            const totalStock = row.offers.reduce((n, o) => n + o.availableUnits, 0);
            const status = row.status;
            return {
                id: row.id,
                titleEn: row.titleEn,
                titleAr: row.titleAr,
                slug: row.slug,
                thumbnail: row.thumbnail ?? undefined,
                categoryName: row.category?.nameEn ?? undefined,
                status,
                statusLabel: product_status_1.LABELS[status],
                availability: row.availability,
                isDropshipping: row.isDropshipping,
                isWholesale: row.isWholesale,
                perishable: row.perishable,
                marketCount: row.offers.length,
                skuCount,
                totalStock,
                fromPrice: row.price === null ? undefined : row.price.toFixed(2),
                currencyCode: row.offers[0]?.country.currencyCode,
                currencySymbol: row.offers[0]?.country.currencySymbol ??
                    row.offers[0]?.country.currencyCode,
                createdAt: row.createdAt.toISOString(),
                updatedAt: row.updatedAt.toISOString(),
            };
        });
    }
    async assertSaleTypeChangeSafe(db, before, productId, next) {
        if (!next.isDropshipping && !next.isWholesale) {
            throw app_exception_1.AppException.validation('Pick how this product is sold — Drop-shipping, Wholesale, or both.');
        }
        if (!before || !productId)
            return;
        const turningOff = (before.isWholesale && !next.isWholesale) ||
            (before.isDropshipping && !next.isDropshipping);
        if (!turningOff)
            return;
        const held = await db.productSku.groupBy({
            by: ['saleType'],
            where: { productId, active: true, deletedAt: null },
            _count: { _all: true },
        });
        const countOf = (t) => held.find((h) => h.saleType === t)?._count._all ?? 0;
        if (before.isWholesale && !next.isWholesale && countOf('wholesale') > 0) {
            throw app_exception_1.AppException.validation(`This product still has ${countOf('wholesale')} wholesale SKU(s). Remove them under the Wholesale tab before turning Wholesale off — unticking it here would strand a merchant's stock.`);
        }
        if (before.isDropshipping && !next.isDropshipping && countOf('dropshipping') > 0) {
            throw app_exception_1.AppException.validation(`This product still has ${countOf('dropshipping')} drop-shipping SKU(s). Remove them under the Drop-shipping tab before turning Drop-shipping off.`);
        }
    }
    async saveContent(input, actorId) {
        if (input.keywords !== undefined && input.keywords !== null) {
            assertJsonArray(input.keywords, 'keywords');
        }
        if (!input.categoryId) {
            throw app_exception_1.AppException.validation('A product needs a category.');
        }
        const before = await this.db.product.findFirst({ where: { id: input.id, deletedAt: null } });
        if (!before)
            throw app_exception_1.AppException.notFound('That product does not exist.');
        this.assertUnchanged(input.updatedAt, before.updatedAt);
        await this.assertSaleTypeChangeSafe(this.db, before, input.id, input);
        const slug = await this.uniqueSlug(input.slug?.trim() || input.titleEn, input.id);
        const data = {
            titleAr: input.titleAr.trim(),
            titleEn: input.titleEn.trim(),
            titleRu: input.titleRu.trim(),
            slug,
            descriptionAr: input.descriptionAr ? sanitizeDescription(input.descriptionAr) : null,
            descriptionEn: input.descriptionEn ? sanitizeDescription(input.descriptionEn) : null,
            descriptionRu: input.descriptionRu ? sanitizeDescription(input.descriptionRu) : null,
            keywords: input.keywords ?? null,
            categoryId: input.categoryId,
            badge: input.badge ?? null,
            thumbnail: input.thumbnail ?? null,
            images: input.images.length ? JSON.stringify(input.images) : null,
            video: input.video ?? null,
            isDropshipping: input.isDropshipping,
            isWholesale: input.isWholesale,
            showPrice: input.showPrice,
            showRequest: input.showRequest,
        };
        await this.db.$transaction(async (tx) => {
            await tx.product.update({ where: { id: input.id }, data });
            if (input.traderIds !== undefined) {
                const incoming = [...new Set(input.traderIds)];
                await tx.productTrader.deleteMany({
                    where: { productId: input.id, traderId: { notIn: incoming } },
                });
                if (incoming.length > 0) {
                    await tx.productTrader.createMany({
                        data: incoming.map((traderId) => ({ productId: input.id, traderId })),
                        skipDuplicates: true,
                    });
                }
            }
        });
        await this.invalidate();
        this.activity.record({
            action: 'product.updated',
            entityType: 'product',
            entityId: input.id,
            entityLabel: data.titleEn,
            summary: `Updated product information for ${data.titleEn}`,
            actorId,
            diff: this.diff(before, data),
        });
        return input.id;
    }
    async saveMarkets(input, actorId, canPrice, canStock) {
        const groups = parseVarietyGroups(input.varieties);
        const before = await this.db.product.findFirst({
            where: { id: input.id, deletedAt: null },
            select: {
                id: true,
                titleEn: true,
                updatedAt: true,
                varieties: true,
                isDropshipping: true,
                isWholesale: true,
            },
        });
        if (!before)
            throw app_exception_1.AppException.notFound('That product does not exist.');
        this.assertUnchanged(input.updatedAt, before.updatedAt);
        if (!input.isDropshipping && !input.isWholesale) {
            throw app_exception_1.AppException.validation('Pick how this product is sold — Drop-shipping, Wholesale, or both.');
        }
        const offers = input.offers.map((o) => this.prepareOffer(this.widen(o, canStock), groups));
        const countryIds = new Set();
        for (const o of offers) {
            if (countryIds.has(o.countryId)) {
                throw app_exception_1.AppException.validation('The same destination country is listed twice — one offer per market.');
            }
            countryIds.add(o.countryId);
        }
        const priced = canPrice
            ? offers
            : await this.stripPrices(input.id, offers);
        const stockLog = [];
        const productId = await this.db.$transaction(async (tx) => {
            await tx.product.update({
                where: { id: input.id },
                data: {
                    varieties: input.varieties ?? null,
                    isDropshipping: input.isDropshipping,
                    isWholesale: input.isWholesale,
                    showPrice: input.showPrice,
                    showRequest: input.showRequest,
                },
            });
            for (const [i, offer] of priced.entries()) {
                await this.writeOffer(tx, input.id, offer, i, before.titleEn, ['dropshipping', 'wholesale'], stockLog, { actorId });
            }
            await this.assertSaleTypeChangeSafe(tx, before, input.id, input);
            if (priced.length > 0) {
                await tx.productCountryOffer.updateMany({
                    where: {
                        productId: input.id,
                        deletedAt: null,
                        countryId: { notIn: [...countryIds] },
                    },
                    data: { active: false },
                });
            }
            await this.syncTopLevelPrice(tx, input.id);
            return input.id;
        }, { timeout: 20_000 });
        await this.invalidate();
        await this.perishable.invalidate(productId);
        for (const m of stockLog) {
            const delta = m.to - m.from;
            this.activity.record({
                action: 'sku.stock_changed',
                entityType: 'sku',
                entityId: m.skuId,
                entityLabel: m.code,
                summary: `${m.code}: ${m.from} → ${m.to} units ` +
                    `(${delta >= 0 ? '+' : ''}${delta}) — from Markets & SKUs`,
                actorId,
                diff: { stock: [m.from, m.to] },
            });
        }
        this.activity.record({
            action: 'product.updated',
            entityType: 'product',
            entityId: productId,
            entityLabel: before.titleEn,
            summary: `Updated markets & SKUs for ${before.titleEn} (${offers.length} market${offers.length === 1 ? '' : 's'})`,
            actorId,
            diff: before.varieties === (input.varieties ?? null)
                ? {}
                : { varieties: [before.varieties, input.varieties ?? null] },
        });
        return productId;
    }
    async stockList(productId, viewerId, scopeMerchantId) {
        const canViewPii = await this.canSeeMerchantName(viewerId);
        const rows = await this.db.productSku.findMany({
            where: { productId, deletedAt: null, ...AdminProductService_1.ownSkuScope(scopeMerchantId) },
            orderBy: [{ countryId: 'asc' }, { ownerKey: 'asc' }, { varietyKey: 'asc' }],
            include: {
                country: { select: { code: true } },
                skuList: { select: { code: true } },
            },
        });
        if (rows.length === 0) {
            const exists = await this.db.product.findFirst({
                where: { id: productId, deletedAt: null },
                select: { id: true },
            });
            if (!exists)
                throw app_exception_1.AppException.notFound('That product does not exist.');
        }
        const names = await this.merchantNames(rows.map((r) => r.merchantId), canViewPii);
        return rows.map((r) => toStockSku(r, names));
    }
    async merchantNames(ids, canViewPii) {
        const unique = [...new Set(ids.filter((i) => i !== null))];
        if (unique.length === 0)
            return new Map();
        const users = await this.prisma.user.findMany({
            where: { id: { in: unique } },
            select: { id: true, username: true },
        });
        return new Map(users.map((u) => [
            String(u.id),
            (0, merchant_ref_1.merchantRef)(u.id, u.username, canViewPii),
        ]));
    }
    async userLabels(ids, canViewPii) {
        const unique = [...new Set(ids)];
        if (unique.length === 0)
            return new Map();
        const users = await this.prisma.user.findMany({
            where: { id: { in: unique } },
            select: { id: true, username: true },
        });
        return new Map(users.map((u) => [String(u.id), (0, merchant_ref_1.merchantRef)(u.id, u.username, canViewPii)]));
    }
    async creatorLabels(ids, viewerId) {
        const unique = [
            ...new Set(ids.filter((i) => !!i).map((i) => BigInt(i))),
        ];
        if (unique.length === 0)
            return new Map();
        return this.userLabels(unique, await this.canSeeMerchantName(viewerId));
    }
    static MOVEMENTS_PAGE = 60;
    static MOVEMENTS_MAX = 200;
    async skuStock(productId, skuId, limit, viewerId, scopeMerchantId) {
        const canViewPii = await this.canSeeMerchantName(viewerId);
        const row = await this.db.productSku.findFirst({
            where: {
                id: BigInt(skuId),
                productId,
                deletedAt: null,
                ...AdminProductService_1.ownSkuScope(scopeMerchantId),
            },
            include: {
                country: { select: { code: true } },
                skuList: { select: { code: true } },
            },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That SKU does not exist on this product.');
        const sku = toStockSku(row, await this.merchantNames([row.merchantId], canViewPii));
        const take = Math.min(Math.max(1, limit ?? AdminProductService_1.MOVEMENTS_PAGE), AdminProductService_1.MOVEMENTS_MAX);
        const { movements, hasMore } = await this.movementsFor([{ id: BigInt(skuId), code: sku.code, saleType: sku.saleType, stock: sku.stock }], take, canViewPii);
        return { sku, movements, hasMore };
    }
    async productMovements(productId, limit, viewerId, scopeMerchantId) {
        const canViewPii = await this.canSeeMerchantName(viewerId);
        const skus = await this.db.productSku.findMany({
            where: { productId, deletedAt: null, ...AdminProductService_1.ownSkuScope(scopeMerchantId) },
            select: { id: true, skuList: { select: { code: true } }, saleType: true, stock: true },
        }).then((rows) => rows.map(({ skuList, ...r }) => ({ ...r, code: skuList.code })));
        if (skus.length === 0) {
            const exists = await this.db.product.findFirst({
                where: { id: productId, deletedAt: null },
                select: { id: true },
            });
            if (!exists)
                throw app_exception_1.AppException.notFound('That product does not exist.');
            return { movements: [], hasMore: false };
        }
        const take = Math.min(Math.max(1, limit ?? AdminProductService_1.MOVEMENTS_PAGE), AdminProductService_1.MOVEMENTS_MAX);
        return this.movementsFor(skus, take, canViewPii);
    }
    async movementsFor(skus, take, canViewPii) {
        const skuIds = skus.map((s) => s.id);
        const skuMetaById = new Map(skus.map((s) => [s.id.toString(), s]));
        const probe = take + 1;
        const [ledger, corrections] = await Promise.all([
            this.db.$queryRaw `
        SELECT m.id, m.sku_id AS skuId, m.qty, m.reason,
               m.actor_id  AS actorId,
               m.created_at AS at,
               o.id         AS orderId,
               o.merchant_id AS orderMerchantId
          FROM order_stock_moves m
          JOIN orders o ON o.id = m.order_id
         WHERE m.sku_id IN (${generated_1.Prisma.join(skuIds)})
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT ${probe}
      `,
            this.db.$queryRaw `
        SELECT id,
               entity_id   AS skuId,
               occurred_at AS at,
               actor_id    AS actorId,
               actor_label AS actorLabel,
               summary,
               diff_json   AS diffJson
          FROM activity_log
         WHERE entity_type = 'sku'
           AND entity_id IN (${generated_1.Prisma.join(skuIds.map((id) => id.toString()))})
           AND action = 'sku.stock_changed'
         ORDER BY occurred_at DESC, id DESC
         LIMIT ${probe}
      `,
        ]);
        const actorIds = [...ledger, ...corrections]
            .map((r) => r.actorId)
            .filter((v) => v !== null);
        const [actorLabels, orderMerchantLabels] = await Promise.all([
            this.userLabels(actorIds, canViewPii),
            this.merchantNames(ledger.map((r) => r.orderMerchantId), canViewPii),
        ]);
        const KIND = {
            confirm: 'order',
            return: 'return',
            reset: 'reset',
            archive: 'archive',
        };
        const LABEL = {
            confirm: 'in transit',
            return: 'returned',
            reset: 'reset',
            archive: 'archived',
        };
        const merged = [];
        for (const r of ledger) {
            const delta = Number(r.qty);
            if (delta === 0)
                continue;
            const label = LABEL[r.reason] ?? r.reason;
            merged.push({
                id: `mv-${r.id.toString()}`,
                skuId: r.skuId.toString(),
                delta,
                kind: KIND[r.reason] ?? r.reason,
                summary: `${label} order #${r.orderId.toString()}`,
                actorLabel: r.actorId === null
                    ? undefined
                    : (actorLabels.get(r.actorId.toString()) ?? undefined),
                merchantName: orderMerchantLabels.get(r.orderMerchantId.toString()),
                at: r.at,
            });
        }
        for (const r of corrections) {
            const pair = readStockDiff(r.diffJson);
            if (!pair)
                continue;
            const delta = pair[1] - pair[0];
            if (delta === 0)
                continue;
            merged.push({
                id: `adj-${r.id.toString()}`,
                skuId: r.skuId,
                delta,
                kind: 'correction',
                summary: `modified from ${pair[0]} to ${pair[1]}`,
                actorLabel: r.actorLabel ??
                    (r.actorId !== null ? actorLabels.get(r.actorId.toString()) : undefined) ??
                    undefined,
                at: r.at,
            });
        }
        merged.sort((a, b) => {
            const d = b.at.getTime() - a.at.getTime();
            return d !== 0 ? d : b.id.localeCompare(a.id);
        });
        const hasMore = ledger.length > take ||
            corrections.length > take ||
            merged.length > take;
        const shown = merged.slice(0, take);
        const running = new Map(skus.map((s) => [s.id.toString(), s.stock]));
        const movements = shown.map((m) => {
            const before = running.get(m.skuId) ?? 0;
            running.set(m.skuId, before - m.delta);
            const meta = skuMetaById.get(m.skuId);
            return {
                id: m.id,
                delta: m.delta,
                balance: before,
                kind: m.kind,
                summary: m.summary,
                actorLabel: m.actorLabel,
                at: m.at.toISOString(),
                prototype: false,
                skuId: m.skuId,
                skuCode: meta?.code ?? '',
                saleType: meta?.saleType ?? 'dropshipping',
                merchantName: m.merchantName,
            };
        });
        return { movements, hasMore };
    }
    async adjustStock(productId, input, actorId, opts) {
        const id = BigInt(input.skuId);
        const current = await this.db.productSku.findFirst({
            where: { id, productId, deletedAt: null },
            select: {
                id: true,
                skuListId: true,
                skuList: { select: { code: true } },
                ownerKey: true,
                stock: true,
            },
        });
        if (!current)
            throw app_exception_1.AppException.notFound('That SKU does not exist on this product.');
        if (current.ownerKey !== 0n) {
            throw app_exception_1.AppException.forbidden("That SKU is a seller's own stock. Their units are their record of goods physically held, not ours to edit.");
        }
        const updated = await this.db.$transaction(async (tx) => {
            const res = await tx.productSku.updateMany({
                where: { id, productId, ownerKey: 0, deletedAt: null, stock: input.expectedStock },
                data: { stock: input.stock, virtualStock: input.virtualStock, onRequest: false },
            });
            if (res.count === 0) {
                throw app_exception_1.AppException.conflict(`Stock for ${current.skuList.code} moved while this page was open — it is no longer ${input.expectedStock}. Reload to see the current figure before adjusting it.`);
            }
            if (opts?.manual) {
                await this.perishable.assertAndRecordIncrease(tx, {
                    productId,
                    skuId: id,
                    delta: input.stock - input.expectedStock,
                    expiresAt: input.expiresAt,
                    actorId,
                });
            }
            if (opts?.totalTo !== undefined) {
                await tx.skuList.update({
                    where: { id: current.skuListId },
                    data: { stock: opts.totalTo },
                });
            }
            else {
                await (0, sku_list_store_1.moveTotals)(tx, [[current.skuListId, input.stock - input.expectedStock]]);
            }
            const row = await tx.productSku.findUniqueOrThrow({
                where: { id },
                include: {
                    country: { select: { code: true } },
                    skuList: { select: { code: true } },
                },
            });
            const agg = await tx.productSku.aggregate({
                where: {
                    productId,
                    countryId: row.countryId,
                    ownerKey: 0,
                    active: true,
                    deletedAt: null,
                },
                _sum: { stock: true },
            });
            await tx.productCountryOffer.update({
                where: { productId_countryId: { productId, countryId: row.countryId } },
                data: { availableUnits: agg._sum.stock ?? 0 },
            });
            return row;
        });
        await this.invalidate();
        if (opts?.manual)
            await this.perishable.invalidate(productId);
        const delta = input.stock - input.expectedStock;
        this.activity.record({
            action: 'sku.stock_changed',
            entityType: 'sku',
            entityId: input.skuId,
            entityLabel: current.skuList.code,
            summary: `${current.skuList.code}: ${input.expectedStock} → ${input.stock} units ` +
                `(${delta >= 0 ? '+' : ''}${delta})` +
                (input.reason ? ` — ${input.reason}` : ''),
            actorId,
            diff: {
                stock: [input.expectedStock, input.stock],
                ...(input.virtualStock === updated.virtualStock && input.virtualStock === input.stock
                    ? {}
                    : { virtualStock: [null, input.virtualStock] }),
            },
        });
        void this.cache.bumpVersion('reports');
        void this.stockBands.applyAndPublish([id], actorId);
        return toStockSku(updated, await this.merchantNames([updated.merchantId], await this.canSeeMerchantName(actorId)));
    }
    async skuLists(args, viewerId) {
        const take = Math.min(Math.max(1, args.take ?? 500), 1000);
        const idList = (args.ids ?? []).filter((s) => /^\d+$/.test(s)).map((s) => BigInt(s));
        const where = [
            generated_1.Prisma.sql `p.deleted_at IS NULL`,
            generated_1.Prisma.sql `EXISTS (SELECT 1 FROM product_skus o WHERE o.sku_list_id = l.id AND o.deleted_at IS NULL)`,
        ];
        if (args.productId != null)
            where.push(generated_1.Prisma.sql `l.product_id = ${args.productId}`);
        if (idList.length)
            where.push(generated_1.Prisma.sql `l.id IN (${generated_1.Prisma.join(idList)})`);
        if (args.productId == null && !idList.length && !args.onlyUnallocated)
            return [];
        const having = args.onlyUnallocated
            ? generated_1.Prisma.sql `HAVING unallocated <> 0 AND EXISTS (SELECT 1 FROM product_skus o WHERE o.sku_list_id = l.id AND o.deleted_at IS NULL)`
            : generated_1.Prisma.empty;
        const lists = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT l.id, l.code, l.product_id, p.title_en, c.code AS country_code,
             l.is_dropshipping, l.is_services, l.stock,
             CAST(l.stock - COALESCE((SELECT SUM(s.stock) FROM product_skus s
                 WHERE s.sku_list_id = l.id AND s.deleted_at IS NULL), 0) AS SIGNED) AS unallocated
        FROM sku_list l
        JOIN products p ON p.id = l.product_id
        JOIN countries c ON c.id = l.country_id
       WHERE ${generated_1.Prisma.join(where, ' AND ')}
       ${having}
       ORDER BY l.product_id, l.code
       LIMIT ${take}`);
        if (lists.length === 0)
            return [];
        const rows = await this.db.productSku.findMany({
            where: { skuListId: { in: lists.map((l) => l.id) }, deletedAt: null },
            orderBy: [{ saleType: 'asc' }, { merchantKey: 'asc' }, { id: 'asc' }],
            select: {
                id: true,
                skuListId: true,
                saleType: true,
                merchantId: true,
                ownerKey: true,
                varietyKey: true,
                stock: true,
                active: true,
                country: { select: { code: true } },
            },
        });
        const names = await this.merchantNames(rows.map((r) => r.merchantId), await this.canSeeMerchantName(viewerId));
        const byList = new Map();
        for (const r of rows) {
            const k = r.skuListId.toString();
            const list = byList.get(k) ?? [];
            list.push({
                skuId: r.id.toString(),
                saleType: r.saleType,
                merchantName: r.merchantId ? names.get(String(r.merchantId)) ?? `#${r.merchantId}` : undefined,
                variety: r.varietyKey ? r.varietyKey.split('|').map((p) => p.split(':')[1] ?? p).join(' / ') : undefined,
                countryCode: r.country.code,
                stock: r.stock,
                editable: r.ownerKey === 0n,
                active: r.active,
            });
            byList.set(k, list);
        }
        return lists.map((l) => ({
            id: l.id.toString(),
            code: l.code,
            productId: Number(l.product_id),
            productTitle: l.title_en,
            countryCode: l.country_code,
            isDropshipping: Number(l.is_dropshipping) === 1,
            isServices: Number(l.is_services) === 1,
            stock: Number(l.stock),
            unallocated: Number(l.unallocated),
            owners: byList.get(l.id.toString()) ?? [],
        }));
    }
    async countToAllocate() {
        const [r] = await this.db.$queryRaw `
      SELECT COUNT(*) n
        FROM sku_list l
        JOIN products p ON p.id = l.product_id
       WHERE p.deleted_at IS NULL
         AND EXISTS (SELECT 1 FROM product_skus o WHERE o.sku_list_id = l.id AND o.deleted_at IS NULL)
         AND l.stock <> COALESCE((SELECT SUM(s.stock) FROM product_skus s
                                   WHERE s.sku_list_id = l.id AND s.deleted_at IS NULL), 0)`;
        return Number(r?.n ?? 0);
    }
    async setSkuListTotal(input, actorId) {
        const listId = BigInt(input.skuListId);
        const sole = await this.db.$transaction(async (tx) => {
            const locked = (await (0, sku_list_store_1.lockForAllocation)(tx, [listId])).get(listId);
            if (!locked)
                throw app_exception_1.AppException.notFound('That SKU does not exist.');
            if (locked.total !== input.expectedStock) {
                throw app_exception_1.AppException.conflict(`The stock of ${locked.code} changed while this page was open — it is now ${locked.total}. Reload before editing it.`);
            }
            const editable = locked.rows.filter((r) => r.ownerKey === 0n);
            if (locked.rows.length === 1 && editable.length === 1) {
                return { skuId: editable[0].skuId, stock: editable[0].stock, code: locked.code, productId: locked.productId };
            }
            await tx.skuList.update({ where: { id: listId }, data: { stock: input.stock } });
            return null;
        });
        if (sole) {
            const row = await this.db.productSku.findUniqueOrThrow({
                where: { id: BigInt(sole.skuId) },
                select: { virtualStock: true },
            });
            await this.adjustStock(sole.productId, {
                skuId: sole.skuId,
                stock: input.stock,
                virtualStock: Math.max(0, row.virtualStock + (input.stock - sole.stock)),
                expectedStock: sole.stock,
                reason: 'Physical stock edited',
                expiresAt: input.expiresAt,
            }, actorId, { totalTo: input.stock, manual: true });
        }
        else {
            this.activity.record({
                action: 'sku_list.stock_changed',
                entityType: 'sku_list',
                entityId: input.skuListId,
                entityLabel: null,
                summary: `Physical stock ${input.expectedStock} → ${input.stock}`,
                actorId,
                diff: { stock: [input.expectedStock, input.stock] },
            });
            await this.invalidate();
        }
        const [entry] = await this.skuLists({ ids: [input.skuListId] }, actorId);
        if (!entry)
            throw app_exception_1.AppException.notFound('That SKU does not exist.');
        return entry;
    }
    async setRowStock(input, actorId) {
        const id = BigInt(input.skuId);
        const row = await this.db.productSku.findFirst({
            where: { id, deletedAt: null },
            select: { productId: true, skuListId: true, stock: true, virtualStock: true, ownerKey: true },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That SKU does not exist.');
        if (row.ownerKey !== 0n) {
            throw app_exception_1.AppException.forbidden("That SKU is a seller's own stock — not ours to edit.");
        }
        if (row.stock !== input.expectedStock) {
            throw app_exception_1.AppException.conflict(`This SKU's stock changed while the page was open — it is now ${row.stock}. Reload before editing it.`);
        }
        const d = input.stock - row.stock;
        if (d !== 0) {
            const live = await this.db.productSku.count({ where: { skuListId: row.skuListId, deletedAt: null } });
            if (live === 1) {
                await this.adjustStock(row.productId, {
                    skuId: input.skuId,
                    stock: input.stock,
                    virtualStock: input.virtualStock ?? Math.max(0, row.virtualStock + d),
                    expectedStock: row.stock,
                    reason: 'Stock edited',
                    expiresAt: input.expiresAt,
                }, actorId, { manual: true });
            }
            else {
                const list = await this.db.skuList.findUniqueOrThrow({
                    where: { id: row.skuListId },
                    select: { stock: true },
                });
                await this.allocate({
                    items: [
                        {
                            skuListId: row.skuListId.toString(),
                            expectedStock: list.stock,
                            moves: [{ skuId: input.skuId, qty: d, expiresAt: input.expiresAt }],
                        },
                    ],
                    confirmExcess: input.confirmExcess,
                }, actorId, { dateEveryIncrease: true });
            }
        }
        if (input.virtualStock !== undefined) {
            const cur = await this.db.productSku.findUniqueOrThrow({
                where: { id },
                select: { stock: true, virtualStock: true },
            });
            if (cur.virtualStock !== input.virtualStock) {
                await this.adjustStock(row.productId, {
                    skuId: input.skuId,
                    stock: cur.stock,
                    virtualStock: input.virtualStock,
                    expectedStock: cur.stock,
                    reason: 'Public stock edited',
                }, actorId);
            }
        }
        const [entry] = await this.skuLists({ ids: [row.skuListId.toString()] }, actorId);
        if (!entry)
            throw app_exception_1.AppException.notFound('That SKU does not exist.');
        return entry;
    }
    async setRowCode(input, actorId) {
        const code = input.code.trim();
        if (!code)
            throw app_exception_1.AppException.validation('A SKU code is required.');
        const id = BigInt(input.skuId);
        const row = await this.db.productSku.findFirst({
            where: { id, deletedAt: null },
            select: {
                productId: true,
                countryId: true,
                skuListId: true,
                stock: true,
                saleType: true,
                merchantKey: true,
                varietyKey: true,
                ownerKey: true,
                skuList: { select: { code: true } },
            },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That SKU does not exist.');
        if (row.ownerKey !== 0n) {
            throw app_exception_1.AppException.forbidden("That SKU is a seller's own stock — not ours to edit.");
        }
        const old = row.skuList.code;
        let newListId = row.skuListId;
        if (code !== old) {
            newListId = await this.db.$transaction(async (tx) => {
                const listId = await (0, sku_list_store_1.resolveOrCreate)(tx, {
                    countryId: row.countryId,
                    code,
                    productId: row.productId,
                    varietyKey: row.varietyKey,
                });
                const clash = await tx.productSku.findFirst({
                    where: { skuListId: listId, saleType: row.saleType, merchantKey: row.merchantKey, id: { not: id } },
                    select: { id: true },
                });
                if (clash) {
                    throw app_exception_1.AppException.validation(row.saleType === 'wholesale'
                        ? `SKU "${code}" is already used by this merchant. Choose a different code.`
                        : `SKU "${code}" is already used under Drop-shipping. Choose a different code.`);
                }
                await tx.productSku.update({ where: { id }, data: { skuListId: listId } });
                await (0, sku_list_store_1.moveTotals)(tx, [
                    [row.skuListId, -row.stock],
                    [listId, row.stock],
                ]);
                await (0, sku_list_store_1.refreshFlags)(tx, [row.skuListId, listId]);
                await (0, sku_list_store_1.dropOrphans)(tx, [row.skuListId]);
                return listId;
            });
            this.activity.record({
                action: 'sku.code_changed',
                entityType: 'sku',
                entityId: input.skuId,
                entityLabel: code,
                summary: `${old} → ${code}`,
                actorId,
                diff: { code: [old, code] },
            });
            await this.invalidate();
            void this.cache.bumpVersion('reports');
        }
        const [entry] = await this.skuLists({ ids: [newListId.toString()] }, actorId);
        if (!entry)
            throw app_exception_1.AppException.notFound('That SKU does not exist.');
        return entry;
    }
    async allocate(input, actorId, opts) {
        const listIds = [...new Set(input.items.map((i) => BigInt(i.skuListId)))];
        if (listIds.length !== input.items.length) {
            throw app_exception_1.AppException.validation('Each SKU may appear once per allocation.');
        }
        const logs = [];
        const bandIds = [];
        const perishableProducts = new Set();
        await this.db.$transaction(async (tx) => {
            const locked = await (0, sku_list_store_1.lockForAllocation)(tx, listIds);
            const offers = new Set();
            for (const item of input.items) {
                const id = BigInt(item.skuListId);
                const l = locked.get(id);
                if (!l)
                    throw app_exception_1.AppException.notFound('That SKU does not exist.');
                if (l.total !== item.expectedStock) {
                    throw app_exception_1.AppException.conflict(`The stock of ${l.code} changed while this window was open — it is now ${l.total}. Reload and allocate again.`);
                }
                const moves = new Map();
                const expiries = new Map();
                for (const m of item.moves) {
                    moves.set(m.skuId, (moves.get(m.skuId) ?? 0) + m.qty);
                    if (m.expiresAt)
                        expiries.set(m.skuId, m.expiresAt);
                }
                for (const [skuId, n] of moves) {
                    const row = l.rows.find((r) => r.skuId === skuId);
                    if (row && row.ownerKey !== 0n && n !== 0) {
                        throw app_exception_1.AppException.forbidden(`${l.code}: a seller's own units are their record of goods held — they cannot be allocated.`);
                    }
                }
                let plan;
                try {
                    plan = (0, sku_list_math_1.planAllocation)(l.total, l.rows, moves, input.confirmExcess);
                }
                catch (e) {
                    if (e instanceof sku_list_math_1.AllocationError) {
                        throw app_exception_1.AppException.validation(`${l.code}: ${e.message}`, {
                            rule: input.confirmExcess ? 'allocation_invalid' : 'allocation_excess',
                            code: l.code,
                            oldTotal: l.total,
                            newTotal: l.total + (e.excessInfo?.totalDelta ?? 0),
                        });
                    }
                    throw e;
                }
                let excessLeft = opts?.dateEveryIncrease ? Number.MAX_SAFE_INTEGER : plan.totalDelta;
                for (const r of plan.rows) {
                    const d = r.to - r.from;
                    const done = await tx.$executeRaw `
            UPDATE product_skus
               SET stock = ${r.to},
                   virtual_stock = GREATEST(CAST(virtual_stock AS SIGNED) + ${d}, 0),
                   on_request = 0
             WHERE id = ${BigInt(r.skuId)} AND stock = ${r.from} AND owner_key = 0`;
                    if (done === 0) {
                        throw app_exception_1.AppException.conflict(`${l.code}: an owner's stock moved meanwhile. Reload and allocate again.`);
                    }
                    if (excessLeft > 0 && d > 0) {
                        const dated = Math.min(d, excessLeft);
                        excessLeft -= dated;
                        const owner = await tx.productSku.findUniqueOrThrow({
                            where: { id: BigInt(r.skuId) },
                            select: { productId: true },
                        });
                        await this.perishable.assertAndRecordIncrease(tx, {
                            productId: owner.productId,
                            skuId: BigInt(r.skuId),
                            delta: dated,
                            expiresAt: expiries.get(r.skuId),
                            actorId,
                        });
                        perishableProducts.add(owner.productId);
                    }
                    bandIds.push(BigInt(r.skuId));
                    logs.push({ skuId: r.skuId, code: l.code, from: r.from, to: r.to, totalDelta: 0 });
                }
                if (plan.totalDelta !== 0) {
                    await tx.$executeRaw `UPDATE sku_list SET stock = stock + ${plan.totalDelta} WHERE id = ${id}`;
                    logs.push({ skuId: '', code: l.code, from: l.total, to: l.total + plan.totalDelta, totalDelta: plan.totalDelta });
                }
                const touchedRows = await tx.productSku.findMany({
                    where: { id: { in: plan.rows.map((r) => BigInt(r.skuId)) } },
                    select: { productId: true, countryId: true },
                });
                for (const t of touchedRows)
                    offers.add(`${t.productId}:${t.countryId}`);
            }
            for (const k of offers) {
                const [productId, countryId] = k.split(':').map(Number);
                const agg = await tx.productSku.aggregate({
                    where: { productId, countryId, ownerKey: 0, saleType: 'dropshipping', active: true, deletedAt: null },
                    _sum: { stock: true },
                });
                await tx.productCountryOffer.updateMany({
                    where: { productId, countryId },
                    data: { availableUnits: agg._sum.stock ?? 0 },
                });
            }
        });
        for (const g of logs) {
            if (g.skuId) {
                this.activity.record({
                    action: 'sku.stock_changed',
                    entityType: 'sku',
                    entityId: g.skuId,
                    entityLabel: g.code,
                    summary: `${g.code}: ${g.from} → ${g.to} units (${g.to - g.from >= 0 ? '+' : ''}${g.to - g.from}) — allocated`,
                    actorId,
                    diff: { stock: [g.from, g.to] },
                });
            }
            else {
                this.activity.record({
                    action: 'sku_list.stock_changed',
                    entityType: 'sku_list',
                    entityId: null,
                    entityLabel: g.code,
                    summary: `${g.code}: physical stock ${g.from} → ${g.to} (confirmed over-allocation)`,
                    actorId,
                    diff: { stock: [g.from, g.to] },
                });
            }
        }
        await this.invalidate();
        for (const pid of perishableProducts)
            await this.perishable.invalidate(pid);
        void this.cache.bumpVersion('reports');
        if (bandIds.length)
            void this.stockBands.applyAndPublish(bandIds, actorId);
        return this.skuLists({ ids: input.items.map((i) => i.skuListId) }, actorId);
    }
    assertUnchanged(seenIso, stored) {
        if (!seenIso)
            return;
        const seen = new Date(seenIso).getTime();
        if (Number.isNaN(seen))
            throw app_exception_1.AppException.validation('Malformed updatedAt token.');
        if (Math.floor(seen / 1000) !== Math.floor(stored.getTime() / 1000)) {
            throw app_exception_1.AppException.conflict('This product was changed by someone else while you were editing. Reload to see their version before saving yours.');
        }
    }
    widen(o, canStock) {
        return {
            ...o,
            skus: o.skus.map((s) => ({
                ...s,
                saleType: s.saleType,
                stock: canStock ? (s.stock ?? undefined) : undefined,
                virtualStock: canStock ? (s.virtualStock ?? undefined) : undefined,
            })),
        };
    }
    async stripPrices(productId, offers) {
        const stored = await this.db.productCountryOffer.findMany({
            where: { productId, deletedAt: null },
            select: {
                countryId: true,
                defaultTraderPrice: true,
                compareAtPrice: true,
                deliveryFeeOverride: true,
                rtoFeeOverride: true,
                callcenterFeeOverride: true,
                markupMinBp: true,
                markupMaxBp: true,
                skus: {
                    where: { deletedAt: null, ownerKey: 0 },
                    select: { varietyKey: true, traderPrice: true },
                },
            },
        });
        const byCountry = new Map(stored.map((o) => [o.countryId, o]));
        const money = (d) => d === null ? undefined : d.toFixed(2);
        return offers.map((offer) => {
            const prev = byCountry.get(offer.countryId);
            const prices = new Map(prev?.skus.map((s) => [s.varietyKey, s.traderPrice]) ?? []);
            return {
                ...offer,
                defaultTraderPrice: money(prev?.defaultTraderPrice ?? null),
                compareAtPrice: money(prev?.compareAtPrice ?? null),
                deliveryFeeOverride: money(prev?.deliveryFeeOverride ?? null),
                rtoFeeOverride: money(prev?.rtoFeeOverride ?? null),
                callcenterFeeOverride: money(prev?.callcenterFeeOverride ?? null),
                markupMinBp: prev?.markupMinBp ?? undefined,
                markupMaxBp: prev?.markupMaxBp ?? undefined,
                skus: offer.skus.map((s) => ({
                    ...s,
                    traderPrice: money(prices.get(s.varietyKey) ?? null),
                })),
            };
        });
    }
    async invalidate() {
        await Promise.all([
            this.cache.bumpVersion('catalog'),
            this.cache.bumpVersion('admincount'),
            this.cache.bumpVersion('export'),
            this.cache.bumpVersion('reports'),
            this.cache.bumpVersion('insights'),
            this.cache.bumpVersion('lp'),
            this.cache.bumpVersion('sellcfg'),
        ]);
        this.storefront.publish(['catalog']);
    }
    async writeOffer(tx, productId, offer, sortOrder, titleEn, reconcile = ['dropshipping', 'wholesale'], stockLog, perishable) {
        const offerData = {
            shipsFromCountryId: offer.shipsFromCountryId,
            defaultTraderPrice: offer.defaultTraderPrice ?? null,
            compareAtPrice: offer.compareAtPrice ?? null,
            deliveryFeeOverride: offer.deliveryFeeOverride ?? null,
            rtoFeeOverride: offer.rtoFeeOverride ?? null,
            callcenterFeeOverride: offer.callcenterFeeOverride ?? null,
            markupMinBp: offer.markupMinBp ?? null,
            markupMaxBp: offer.markupMaxBp ?? null,
            active: offer.active,
            sortOrder: offer.sortOrder || sortOrder,
            deletedAt: null,
            deletedBy: null,
            deletedBatch: null,
        };
        await tx.productCountryOffer.upsert({
            where: {
                productId_countryId: { productId, countryId: offer.countryId },
            },
            create: { productId, countryId: offer.countryId, ...offerData },
            update: offerData,
        });
        const existing = await tx.productSku.findMany({
            where: { productId, countryId: offer.countryId, ownerKey: 0 },
            select: {
                id: true,
                deletedAt: true,
                skuListId: true,
                skuList: { select: { code: true } },
                varietyKey: true,
                saleType: true,
                merchantKey: true,
                stock: true,
            },
        });
        const totals = new Map();
        const addTotal = (listId, d) => {
            totals.set(listId, (totals.get(listId) ?? 0) + d);
        };
        const touched = new Set();
        const left = new Set();
        const assertSeatFree = async (listId, saleType, merchantKey, code, exceptId) => {
            const clash = await tx.productSku.findFirst({
                where: {
                    skuListId: listId,
                    saleType: saleType,
                    merchantKey,
                    ...(exceptId !== undefined ? { id: { not: exceptId } } : {}),
                },
                select: { id: true, deletedAt: true },
            });
            if (clash?.deletedAt) {
                throw app_exception_1.AppException.validation(`SKU "${code}" already exists but is ARCHIVED (soft-deleted, SKU #${clash.id}). Restore it from Archive → SKUs instead of adding it again.`);
            }
            if (clash) {
                throw app_exception_1.AppException.validation(saleType === 'wholesale'
                    ? `SKU "${code}" is already used by this merchant under Services. The same code may be reused for a DIFFERENT merchant or under Drop-shipping, but not twice in one place.`
                    : `SKU "${code}" is already used under Drop-shipping. The same code may be reused under Services, but not twice in one place.`);
            }
        };
        const laneOf = (saleType, merchantKey, varietyKey) => `${saleType}|${merchantKey}|${varietyKey}`;
        const byKey = new Map(existing.map((s) => [laneOf(s.saleType, s.merchantKey, s.varietyKey), s.id]));
        const priorByLane = new Map(existing.map((s) => [laneOf(s.saleType, s.merchantKey, s.varietyKey), s]));
        const wanted = new Set();
        let countryCode;
        const perishableProduct = perishable !== undefined &&
            offer.skus.some((s) => s.stock !== undefined) &&
            (await tx.product.findUnique({ where: { id: productId }, select: { perishable: true } }))?.perishable === true;
        for (const sku of offer.skus) {
            const merchantKey = sku.merchantId ? BigInt(sku.merchantId) : 0n;
            const lane = laneOf(sku.saleType, merchantKey, sku.varietyKey);
            wanted.add(lane);
            const id = byKey.get(lane);
            const skuData = {
                varietyJson: sku.varietyJson,
                traderPrice: sku.traderPrice ?? null,
                ...(sku.traderId === undefined
                    ? {}
                    : { traderId: sku.saleType === 'wholesale' ? null : sku.traderId }),
                ...(sku.stock === undefined
                    ? {}
                    : { stock: sku.stock, virtualStock: sku.virtualStock ?? sku.stock }),
                shippingLaneId: sku.shippingLaneId ?? null,
                active: sku.active,
            };
            if (id !== undefined) {
                const prior = priorByLane.get(lane);
                const revive = prior.deletedAt !== null;
                let lockedStock = prior.stock;
                if (perishableProduct && sku.stock !== undefined) {
                    const [cur] = await tx.$queryRaw `
            SELECT stock FROM product_skus WHERE id = ${id} FOR UPDATE`;
                    lockedStock = Number(cur?.stock ?? prior.stock);
                }
                if (stockLog &&
                    sku.stock !== undefined &&
                    prior &&
                    prior.stock !== sku.stock) {
                    stockLog.push({
                        skuId: String(id),
                        code: prior.skuList.code,
                        from: prior.stock,
                        to: sku.stock,
                    });
                }
                const trimmedCode = sku.code?.trim();
                const codeChanged = !!trimmedCode && !!prior && trimmedCode !== prior.skuList.code;
                let listId = prior.skuListId;
                if (codeChanged) {
                    listId = await (0, sku_list_store_1.resolveOrCreate)(tx, {
                        countryId: offer.countryId,
                        code: trimmedCode,
                        productId,
                        varietyKey: sku.varietyKey,
                    });
                    await assertSeatFree(listId, sku.saleType, merchantKey, trimmedCode, id);
                    addTotal(prior.skuListId, -prior.stock);
                    addTotal(listId, sku.stock ?? prior.stock);
                    left.add(prior.skuListId);
                    touched.add(prior.skuListId);
                }
                else if (sku.stock !== undefined && prior && sku.stock !== prior.stock) {
                    addTotal(listId, sku.stock - prior.stock);
                }
                touched.add(listId);
                await tx.productSku.update({
                    where: { id },
                    data: {
                        ...skuData,
                        ...(codeChanged ? { skuListId: listId } : {}),
                        ...(revive ? { deletedAt: null, deletedBy: null, deletedBatch: null } : {}),
                    },
                });
                if (perishable && sku.stock !== undefined) {
                    await this.perishable.assertAndRecordIncrease(tx, {
                        productId,
                        skuId: id,
                        delta: sku.stock - lockedStock,
                        expiresAt: sku.expiresAt,
                        actorId: perishable.actorId,
                    });
                }
            }
            else {
                if (countryCode === undefined) {
                    const country = await tx.country.findUnique({
                        where: { id: offer.countryId },
                        select: { code: true },
                    });
                    countryCode = country?.code ?? 'XX';
                }
                const newCode = sku.code?.trim()
                    ? sku.code.trim()
                    : await this.skuCode(tx, productId, offer.countryId, countryCode, titleEn);
                const newListId = await (0, sku_list_store_1.resolveOrCreate)(tx, {
                    countryId: offer.countryId,
                    code: newCode,
                    productId,
                    varietyKey: sku.varietyKey,
                });
                await assertSeatFree(newListId, sku.saleType, merchantKey, newCode);
                addTotal(newListId, sku.stock ?? 0);
                touched.add(newListId);
                const created = await tx.productSku.create({
                    data: {
                        productId,
                        countryId: offer.countryId,
                        skuListId: newListId,
                        varietyKey: sku.varietyKey,
                        ownerKey: 0,
                        saleType: sku.saleType,
                        merchantId: sku.merchantId ? BigInt(sku.merchantId) : null,
                        merchantKey,
                        stock: 0,
                        virtualStock: 0,
                        ...skuData,
                    },
                });
                if (perishable && sku.stock !== undefined) {
                    await this.perishable.assertAndRecordIncrease(tx, {
                        productId,
                        skuId: created.id,
                        delta: sku.stock,
                        expiresAt: sku.expiresAt,
                        actorId: perishable.actorId,
                    });
                }
            }
        }
        const gone = existing
            .filter((s) => s.deletedAt === null &&
            reconcile.includes(s.saleType) &&
            !wanted.has(laneOf(s.saleType, s.merchantKey, s.varietyKey)))
            .map((s) => s.id);
        if (gone.length > 0) {
            await tx.productSku.updateMany({ where: { id: { in: gone } }, data: { active: false } });
        }
        await (0, sku_list_store_1.moveTotals)(tx, totals);
        await (0, sku_list_store_1.refreshFlags)(tx, touched);
        await (0, sku_list_store_1.dropOrphans)(tx, left);
        const agg = await tx.productSku.aggregate({
            where: {
                productId,
                countryId: offer.countryId,
                ownerKey: 0,
                saleType: 'dropshipping',
                active: true,
                deletedAt: null,
            },
            _count: { _all: true },
            _min: { traderPrice: true },
            _max: { traderPrice: true },
            _sum: { stock: true },
        });
        await tx.productCountryOffer.update({
            where: { productId_countryId: { productId, countryId: offer.countryId } },
            data: {
                skuCount: agg._count._all,
                availableUnits: agg._sum.stock ?? 0,
                minTraderPrice: agg._min.traderPrice ?? null,
                maxTraderPrice: agg._max.traderPrice ?? null,
            },
        });
    }
    async syncTopLevelPrice(tx, productId) {
        const primary = await tx.productCountryOffer.findFirst({
            where: { productId, active: true, deletedAt: null },
            orderBy: [{ sortOrder: 'asc' }, { countryId: 'asc' }],
            select: { minTraderPrice: true, compareAtPrice: true },
        });
        await tx.product.update({
            where: { id: productId },
            data: {
                price: primary?.minTraderPrice ?? null,
                compareAtPrice: primary?.compareAtPrice ?? null,
            },
        });
    }
    prepareOffer(offer, groups) {
        if (offer.markupMinBp !== undefined &&
            offer.markupMaxBp !== undefined &&
            offer.markupMinBp > offer.markupMaxBp) {
            throw app_exception_1.AppException.validation('The minimum markup cannot exceed the maximum.');
        }
        const seen = new Set();
        const skus = offer.skus.map((s) => {
            const { key, json } = canonicalVarietyKey(s.varietyKey, groups);
            const lane = `${s.saleType}|${s.merchantId ?? 0}|${key}`;
            if (seen.has(lane)) {
                throw app_exception_1.AppException.validation(s.saleType === 'wholesale'
                    ? `Two wholesale SKUs describe the same combination (${key || 'no options'}) for the same merchant in one market.`
                    : `Two SKUs describe the same combination (${key || 'no options'}) in one market.`);
            }
            seen.add(lane);
            return { ...s, varietyKey: key, varietyJson: json };
        });
        if (groups.length > 0 && skus.length === 0) {
            throw app_exception_1.AppException.validation('This product declares options but this market has no SKUs — nothing would be buyable.');
        }
        return { ...offer, skus };
    }
    async skuCode(tx, productId, countryId, countryCode, titleEn) {
        const titleInitials = titleEn
            .split(/\s+/)
            .map((word) => word.replace(/[^a-zA-Z0-9]/g, ''))
            .filter((word) => word.length > 0)
            .map((word) => word.charAt(0).toUpperCase())
            .join('') || 'X';
        for (let n = 0; n < 50; n++) {
            const random = 101 + Math.floor(Math.random() * 899);
            const candidate = `${countryCode}-${titleInitials}-${random}${productId}`
                .slice(0, 64)
                .toUpperCase();
            const clash = await tx.skuList.findUnique({
                where: { countryId_code: { countryId, code: candidate } },
                select: { id: true },
            });
            if (!clash)
                return candidate;
        }
        throw app_exception_1.AppException.validation('Could not derive a unique SKU code.');
    }
    async uniqueSlug(desired, excludeId) {
        const base = desired
            .toLowerCase()
            .normalize('NFKD')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 200) || 'product';
        for (let n = 0; n < 50; n++) {
            const candidate = n === 0 ? base : `${base}-${n}`;
            const clash = await this.db.product.findFirst({
                where: { slug: candidate },
                select: { id: true },
            });
            if (!clash || clash.id === excludeId)
                return candidate;
        }
        throw app_exception_1.AppException.validation('Could not derive a unique slug for that title.');
    }
    diff(before, after) {
        const out = {};
        for (const [k, v] of Object.entries(after)) {
            const prev = before?.[k];
            const norm = (x) => x instanceof Date ? x.toISOString() : (x?.toString?.() ?? x);
            if (before === null || norm(prev) !== norm(v))
                out[k] = [prev ?? null, v ?? null];
        }
        return out;
    }
};
exports.AdminProductService = AdminProductService;
exports.AdminProductService = AdminProductService = AdminProductService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        activity_service_1.ActivityService,
        prisma_service_1.PrismaService,
        storefront_publisher_service_1.StorefrontPublisherService,
        notifications_service_1.NotificationsService,
        signals_service_1.SignalsService,
        stock_band_service_1.StockBandService,
        authz_service_1.AuthzService,
        perishable_service_1.PerishableService])
], AdminProductService);
function toStockSku(row, merchantNames) {
    return {
        id: String(row.id),
        code: row.skuList.code,
        varietyKey: row.varietyKey,
        varietyJson: row.varietyJson ?? undefined,
        countryId: row.countryId,
        countryCode: row.country.code,
        stock: row.stock,
        virtualStock: row.virtualStock,
        expiredStock: row.expiredStock,
        onRequest: row.onRequest,
        active: row.active,
        ownerSellerId: row.ownerSellerId === null ? undefined : String(row.ownerSellerId),
        saleType: row.saleType,
        merchantId: row.merchantId === null ? undefined : String(row.merchantId),
        merchantName: row.merchantId === null
            ? undefined
            : merchantNames?.get(String(row.merchantId)),
        updatedAt: row.updatedAt.toISOString(),
    };
}
function readStockDiff(raw) {
    if (!raw)
        return null;
    try {
        const parsed = JSON.parse(raw);
        const pair = parsed.stock;
        if (Array.isArray(pair) &&
            pair.length === 2 &&
            typeof pair[0] === 'number' &&
            typeof pair[1] === 'number') {
            return [pair[0], pair[1]];
        }
        return null;
    }
    catch {
        return null;
    }
}
function parseImages(raw) {
    if (!raw)
        return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    }
    catch {
        return [];
    }
}
function assertJsonArray(raw, field) {
    let parsed;
    try {
        parsed = JSON.parse(raw);
    }
    catch {
        throw app_exception_1.AppException.validation(`${field} is not valid JSON.`);
    }
    if (!Array.isArray(parsed)) {
        throw app_exception_1.AppException.validation(`${field} must be a JSON array.`);
    }
    return parsed;
}
function parseVarietyGroups(raw) {
    if (!raw || raw.trim() === '' || raw.trim() === '[]')
        return [];
    const parsed = assertJsonArray(raw, 'varieties');
    const groups = [];
    const seenKeys = new Set();
    for (const g of parsed) {
        if (typeof g !== 'object' || g === null) {
            throw app_exception_1.AppException.validation('Each variety group must be an object.');
        }
        const rec = g;
        const key = typeof rec.key === 'string' ? rec.key.trim().toLowerCase() : '';
        if (!key)
            throw app_exception_1.AppException.validation('A variety group is missing its key.');
        if (seenKeys.has(key)) {
            throw app_exception_1.AppException.validation(`Duplicate variety group "${key}".`);
        }
        seenKeys.add(key);
        const rawValues = Array.isArray(rec.values) ? rec.values : [];
        const values = [];
        const seenValues = new Set();
        for (const v of rawValues) {
            if (typeof v !== 'object' || v === null)
                continue;
            const vr = v;
            const value = typeof vr.v === 'string' ? vr.v.trim().toLowerCase() : '';
            if (!value)
                continue;
            if (seenValues.has(value)) {
                throw app_exception_1.AppException.validation(`Duplicate value "${value}" in "${key}".`);
            }
            seenValues.add(value);
            values.push({
                v: value,
                label: vr.label ?? undefined,
                hex: typeof vr.hex === 'string' ? vr.hex : undefined,
            });
        }
        if (values.length === 0) {
            throw app_exception_1.AppException.validation(`Variety group "${key}" has no values.`);
        }
        groups.push({ key, values });
    }
    return groups;
}
function canonicalVarietyKey(raw, groups) {
    if (groups.length === 0) {
        if (raw.trim() !== '') {
            throw app_exception_1.AppException.validation(`SKU declares options ("${raw}") but the product defines none.`);
        }
        return { key: '', json: null };
    }
    const picked = new Map();
    for (const part of raw.split('|')) {
        if (!part.trim())
            continue;
        const i = part.indexOf(':');
        if (i <= 0) {
            throw app_exception_1.AppException.validation(`Malformed option "${part}" — expected "key:value".`);
        }
        picked.set(part.slice(0, i).trim().toLowerCase(), part.slice(i + 1).trim().toLowerCase());
    }
    const parts = [];
    const json = {};
    for (const g of [...groups].sort((a, b) => a.key.localeCompare(b.key))) {
        const value = picked.get(g.key);
        if (value === undefined) {
            throw app_exception_1.AppException.validation(`A SKU is missing the "${g.key}" option.`);
        }
        if (!g.values.some((v) => v.v === value)) {
            throw app_exception_1.AppException.validation(`"${value}" is not a declared value of "${g.key}".`);
        }
        parts.push(`${g.key}:${value}`);
        json[g.key] = value;
        picked.delete(g.key);
    }
    if (picked.size > 0) {
        throw app_exception_1.AppException.validation(`A SKU declares undefined option(s): ${[...picked.keys()].join(', ')}.`);
    }
    return { key: parts.join('|'), json: JSON.stringify(json).slice(0, 512) };
}
//# sourceMappingURL=admin.product.service.js.map