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
var BulkActionsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BulkActionsService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const app_exception_1 = require("../common/errors/app.exception");
const cache_service_1 = require("../cache/cache.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const activity_service_1 = require("../activity/activity.service");
const sell_price_service_1 = require("../pricing/sell-price.service");
const sell_rules_service_1 = require("../pricing/sell-rules.service");
const stock_band_service_1 = require("../notifications/stock-band.service");
const perishable_service_1 = require("../perishable/perishable.service");
const merchant_ref_1 = require("../common/merchant-ref");
const authz_service_1 = require("../authz/authz.service");
const product_status_1 = require("../catalog/product-status");
const bulk_actions_constants_1 = require("./bulk-actions.constants");
const D = (v) => new generated_1.Prisma.Decimal(v);
const TARGET_SELECT = {
    id: true,
    productId: true,
    countryId: true,
    skuListId: true,
    stock: true,
    virtualStock: true,
    onRequest: true,
    traderPrice: true,
    saleType: true,
    merchantKey: true,
    merchantId: true,
    skuList: { select: { code: true } },
    country: { select: { code: true } },
};
class RowError extends Error {
}
let BulkActionsService = BulkActionsService_1 = class BulkActionsService {
    db;
    cache;
    storefront;
    activity;
    sellPrices;
    rules;
    stockBands;
    authz;
    perishable;
    logger = new common_1.Logger(BulkActionsService_1.name);
    constructor(db, cache, storefront, activity, sellPrices, rules, stockBands, authz, perishable) {
        this.db = db;
        this.cache = cache;
        this.storefront = storefront;
        this.activity = activity;
        this.sellPrices = sellPrices;
        this.rules = rules;
        this.stockBands = stockBands;
        this.authz = authz;
        this.perishable = perishable;
    }
    async merchants(search, canViewPii) {
        const q = (search ?? '').trim().slice(0, 60);
        const or = [];
        if (/^\d{1,18}$/.test(q))
            or.push({ id: BigInt(q) });
        else if (q) {
            for (const f of ['first_name', 'last_name', 'username']) {
                or.push({ [f]: { contains: q } });
            }
        }
        const rows = await this.db.users.findMany({
            where: {
                deleted_at: null,
                user_roles: { some: { roles: { key: { in: ['merchant', 'agency'] } } } },
                ...(or.length ? { OR: or } : {}),
            },
            select: { id: true, username: true },
            orderBy: [{ first_name: 'asc' }, { username: 'asc' }],
            take: 20,
        });
        return rows.map((u) => ({
            id: u.id.toString(),
            label: (0, merchant_ref_1.merchantRef)(u.id, u.username, canViewPii),
        }));
    }
    async run(input, actorId) {
        const markets = [...new Set(input.markets)];
        if (markets.length === 0)
            throw app_exception_1.AppException.validation('Pick at least one market.');
        const merchantKey = markets.includes('services') && input.merchantId ? BigInt(input.merchantId) : null;
        const ctx = {
            action: input.action,
            markets,
            merchantKey,
            actorId,
            rules: input.action === 'price' ? await this.rules.all() : null,
            held: input.action === 'status' && actorId !== null ? await this.authz.getEffectivePermissions(actorId) : null,
            touched: { skuIds: new Set(), sellKeys: new Map(), any: false },
        };
        const outcomes = [];
        for (const row of input.rows) {
            try {
                outcomes.push(await this.applyRow(ctx, row));
            }
            catch (e) {
                if (e instanceof RowError) {
                    outcomes.push({ row: row.row, status: 'failed', changed: 0, same: 0, message: e.message });
                }
                else {
                    this.logger.error(`bulk ${input.action} row ${row.row} failed: ${e.stack ?? e}`);
                    outcomes.push({
                        row: row.row,
                        status: 'failed',
                        changed: 0,
                        same: 0,
                        message: 'Unexpected error while saving this row — nothing was changed for it.',
                    });
                }
            }
        }
        if (ctx.touched.any)
            await this.afterChunk(ctx);
        return {
            updated: outcomes.filter((o) => o.status === 'updated').length,
            unchanged: outcomes.filter((o) => o.status === 'unchanged').length,
            failed: outcomes.filter((o) => o.status === 'failed').length,
            outcomes,
        };
    }
    async applyRow(ctx, row) {
        const sku = (row.sku ?? '').trim();
        const pid = (0, bulk_actions_constants_1.parseProductIdCell)(row.productId);
        if (!pid.ok)
            throw new RowError(pid.error);
        if (!sku && pid.value === null)
            throw new RowError('Row has neither a SKU nor a product ID.');
        if (ctx.action === 'status')
            return this.applyStatus(ctx, row, sku, pid.value);
        const targets = await this.targetsFor(ctx, sku, pid.value);
        if (targets.length === 0) {
            throw new RowError(`No SKU matched${sku ? ` "${sku.slice(0, 40)}"` : ''}${pid.value ? ` (product #${pid.value})` : ''} in the selected market(s).`);
        }
        const res = ctx.action === 'stock'
            ? await this.applyStock(ctx, row, targets)
            : await this.applyPrice(ctx, row, targets);
        const label = sku || `product #${pid.value}`;
        if (res.changed > 0) {
            this.activity.record({
                action: ctx.action === 'stock' ? 'sku.stock_changed' : 'product.pricing_changed',
                entityType: 'sku',
                entityId: res.firstId.toString(),
                entityLabel: label,
                summary: `Bulk ${ctx.action}: ${label} — ${res.changed} SKU row(s) changed, ${res.same} already matched. ${res.detail}`,
                actorId: ctx.actorId,
            });
        }
        return {
            row: row.row,
            status: res.changed > 0 ? 'updated' : 'unchanged',
            changed: res.changed,
            same: res.same,
            message: res.changed > 0 ? res.detail || undefined : res.detail || 'Already up to date.',
        };
    }
    async targetsFor(ctx, sku, productId) {
        const lanes = [];
        if (ctx.markets.includes('dropshipping'))
            lanes.push({ saleType: 'dropshipping', merchantKey: 0n });
        if (ctx.markets.includes('services')) {
            lanes.push({
                saleType: 'wholesale',
                merchantKey: ctx.merchantKey !== null ? ctx.merchantKey : { not: 0n },
            });
        }
        return this.db.productSku.findMany({
            where: {
                deletedAt: null,
                ownerKey: 0n,
                OR: lanes,
                ...(productId !== null ? { productId } : {}),
                ...(sku ? { skuList: { code: sku } } : {}),
            },
            select: TARGET_SELECT,
            orderBy: { id: 'asc' },
            take: 500,
        });
    }
    async applyStock(ctx, row, targets) {
        const parsed = (0, bulk_actions_constants_1.parseStockCell)(row.stock);
        if (!parsed.ok)
            throw new RowError(parsed.error);
        const want = parsed.value;
        if (want === null)
            throw new RowError('Stock cell is empty.');
        const ids = targets.map((t) => t.id);
        const changedIds = [];
        const perishableProducts = new Set();
        let same = 0;
        await this.db.$transaction(async (tx) => {
            const locked = await tx.$queryRaw `SELECT id, stock, virtual_stock, on_request FROM product_skus
           WHERE id IN (${generated_1.Prisma.join(ids)}) AND deleted_at IS NULL AND owner_key = 0
           ORDER BY id FOR UPDATE`;
            const byId = new Map(locked.map((r) => [BigInt(r.id), r]));
            const deltas = new Map();
            const offers = new Set();
            for (const t of targets) {
                const cur = byId.get(t.id);
                if (!cur)
                    continue;
                if (Number(cur.stock) === want && Number(cur.virtual_stock) === want && !cur.on_request) {
                    same++;
                    continue;
                }
                await tx.productSku.update({
                    where: { id: t.id },
                    data: { stock: want, virtualStock: want, onRequest: false },
                });
                try {
                    await this.perishable.assertAndRecordIncrease(tx, {
                        productId: t.productId,
                        skuId: t.id,
                        delta: want - Number(cur.stock),
                        expiresAt: row.expiresAt,
                        actorId: ctx.actorId,
                    });
                }
                catch (e) {
                    if (e instanceof app_exception_1.AppException)
                        throw new RowError(e.message);
                    throw e;
                }
                perishableProducts.add(t.productId);
                deltas.set(t.skuListId, (deltas.get(t.skuListId) ?? 0) + (want - Number(cur.stock)));
                changedIds.push(t.id);
                if (t.saleType === 'dropshipping')
                    offers.add(`${t.productId}:${t.countryId}`);
            }
            await moveTotals(tx, deltas);
            for (const key of offers) {
                const [productId, countryId] = key.split(':').map(Number);
                const agg = await tx.productSku.aggregate({
                    where: { productId, countryId, ownerKey: 0, saleType: 'dropshipping', active: true, deletedAt: null },
                    _sum: { stock: true },
                });
                await tx.productCountryOffer.update({
                    where: { productId_countryId: { productId, countryId } },
                    data: { availableUnits: agg._sum.stock ?? 0 },
                });
            }
        }, { timeout: 20_000 });
        for (const pid of perishableProducts)
            await this.perishable.invalidate(pid);
        if (changedIds.length) {
            ctx.touched.any = true;
            changedIds.forEach((i) => ctx.touched.skuIds.add(i));
        }
        return {
            changed: changedIds.length,
            same,
            firstId: changedIds[0] ?? targets[0].id,
            detail: changedIds.length ? `Stock set to ${want}.` : '',
        };
    }
    async applyPrice(ctx, row, targets) {
        const cells = {
            trader: (0, bulk_actions_constants_1.parseMoneyCell)(row.productPrice, 'Product price'),
            sell: (0, bulk_actions_constants_1.parseMoneyCell)(row.sellingPrice, 'Selling price'),
            up: (0, bulk_actions_constants_1.parseMoneyCell)(row.upsellPrice, 'Upsell price'),
        };
        for (const c of Object.values(cells))
            if (!c.ok)
                throw new RowError(c.error);
        const trader = cells.trader.ok && cells.trader.value ? D(cells.trader.value) : null;
        const sell = cells.sell.ok && cells.sell.value ? D(cells.sell.value) : null;
        const up = cells.up.ok && cells.up.value ? D(cells.up.value) : null;
        if (!trader && !sell && !up)
            throw new RowError('No price values in this row.');
        const ids = targets.map((t) => t.id);
        const existing = await this.db.productSellPrice.findMany({
            where: { skuId: { in: ids }, deletedAt: null },
            select: { skuId: true, merchantKey: true, sellPrice: true, upSellPrice: true },
        });
        const sp = new Map(existing.map((e) => [`${e.merchantKey}:${e.skuId}`, e]));
        const rules = ctx.rules ?? {};
        const plans = [];
        let same = 0;
        for (const t of targets) {
            const ex = sp.get(`${t.merchantKey}:${t.id}`);
            const effTrader = trader ?? t.traderPrice ?? D(0);
            if (t.merchantKey === 0n) {
                if (sell) {
                    const { floor } = sell_rules_service_1.SellRulesService.derivePrimary(rules[t.countryId], effTrader);
                    if (floor === null) {
                        throw new RowError(`${t.country.code} has no operation fee configured (Country fees), so ${t.skuList.code} cannot take a selling price.`);
                    }
                    if (sell.lessThan(floor)) {
                        throw new RowError(`${t.skuList.code}: selling price cannot be below ${floor.toFixed(2)} (${t.country.code}).`);
                    }
                }
                if (up) {
                    const { floor } = sell_rules_service_1.SellRulesService.derive(rules[t.countryId], effTrader);
                    if (floor === null) {
                        throw new RowError(`${t.country.code} has no pricing amounts configured, so ${t.skuList.code} cannot take an upsell price.`);
                    }
                    if (up.lessThan(floor)) {
                        throw new RowError(`${t.skuList.code}: upsell price cannot be below ${floor.toFixed(2)} (${t.country.code}).`);
                    }
                }
            }
            const p = {
                t,
                trader: trader && !(t.traderPrice && t.traderPrice.equals(trader)) ? trader : null,
                sell: sell && !(ex?.sellPrice && ex.sellPrice.equals(sell)) ? sell : null,
                up: up && !(ex?.upSellPrice && ex.upSellPrice.equals(up)) ? up : null,
            };
            if (!p.trader && !p.sell && !p.up)
                same++;
            else
                plans.push(p);
        }
        if (plans.length) {
            await this.db.$transaction(async (tx) => {
                const dsOffers = new Set();
                for (const p of plans) {
                    if (p.trader) {
                        await tx.productSku.update({ where: { id: p.t.id }, data: { traderPrice: p.trader } });
                        if (p.t.saleType === 'dropshipping')
                            dsOffers.add(`${p.t.productId}:${p.t.countryId}`);
                    }
                    if (p.sell || p.up) {
                        await tx.productSellPrice.upsert({
                            where: { merchantKey_skuId: { merchantKey: p.t.merchantKey, skuId: p.t.id } },
                            create: {
                                merchantKey: p.t.merchantKey,
                                merchantId: p.t.merchantId,
                                skuId: p.t.id,
                                productId: p.t.productId,
                                countryId: p.t.countryId,
                                sellPrice: p.sell,
                                upSellPrice: p.up,
                            },
                            update: {
                                ...(p.sell ? { sellPrice: p.sell } : {}),
                                ...(p.up ? { upSellPrice: p.up } : {}),
                                active: true,
                            },
                        });
                    }
                }
                await rollTraderPrices(tx, dsOffers);
            }, { timeout: 20_000 });
            ctx.touched.any = true;
            for (const p of plans) {
                ctx.touched.skuIds.add(p.t.id);
                if (p.sell || p.up) {
                    const set = ctx.touched.sellKeys.get(p.t.merchantKey) ?? new Set();
                    set.add(p.t.id);
                    ctx.touched.sellKeys.set(p.t.merchantKey, set);
                }
            }
        }
        const parts = [trader && 'product price', sell && 'selling price', up && 'upsell price'].filter(Boolean);
        return {
            changed: plans.length,
            same,
            firstId: plans[0]?.t.id ?? targets[0].id,
            detail: plans.length ? `Set ${parts.join(', ')}.` : '',
        };
    }
    async applyStatus(ctx, row, sku, productId) {
        const cells = {
            showPrice: (0, bulk_actions_constants_1.parseToggleCell)(row.showPrice, 'Show price'),
            showStock: (0, bulk_actions_constants_1.parseToggleCell)(row.showStock, 'Show stock'),
            visibility: (0, bulk_actions_constants_1.parseToggleCell)(row.visibility, 'Visibility'),
        };
        for (const c of Object.values(cells))
            if (!c.ok)
                throw new RowError(c.error);
        const st = (0, bulk_actions_constants_1.parseStatusCell)(row.status);
        if (!st.ok)
            throw new RowError(st.error);
        const want = {
            showPrice: cells.showPrice.ok ? cells.showPrice.value : null,
            showRequest: cells.showStock.ok ? cells.showStock.value : null,
            availability: cells.visibility.ok ? cells.visibility.value : null,
            status: st.value,
        };
        if (Object.values(want).every((v) => v === null)) {
            throw new RowError('No status values in this row — fill at least one of Show price, Show stock, Visibility or Status.');
        }
        let ids;
        if (sku) {
            const skus = await this.db.productSku.findMany({
                where: { deletedAt: null, skuList: { code: sku }, ...(productId !== null ? { productId } : {}) },
                select: { productId: true },
                distinct: ['productId'],
                take: 500,
            });
            ids = skus.map((r) => r.productId);
        }
        else {
            ids = [productId];
        }
        const label = sku || `product #${productId}`;
        if (ids.length === 0)
            throw new RowError(`No product matched "${label.slice(0, 40)}".`);
        const held = ctx.held ?? new Set();
        const gates = new Set(held);
        if (held.has('products.publish'))
            Object.values(product_status_1.STAGE_PERMISSION).forEach((g) => gates.add(g));
        const changes = [];
        let same = 0;
        await this.db.$transaction(async (tx) => {
            const locked = await tx.$queryRaw `SELECT id, title_en, status, show_price, show_request, availability
             FROM products WHERE id IN (${generated_1.Prisma.join(ids)}) AND deleted_at IS NULL
            ORDER BY id FOR UPDATE`;
            if (locked.length === 0)
                throw new RowError(`No product matched "${label.slice(0, 40)}".`);
            for (const raw of locked) {
                const p = { ...raw, id: Number(raw.id) };
                const c = { p, data: {}, diff: {} };
                const flag = (k, col) => {
                    const v = want[k];
                    if (v !== null && Boolean(col) !== v) {
                        c.data[k] = v;
                        c.diff[k] = [Boolean(col), v];
                    }
                };
                flag('showPrice', p.show_price);
                flag('showRequest', p.show_request);
                flag('availability', p.availability);
                if (want.status !== null && want.status !== p.status) {
                    if (!(0, product_status_1.allowedTransitions)(p.status, gates).some((t) => t.to === want.status)) {
                        throw new RowError(`Product #${p.id}: you cannot move "${product_status_1.LABELS[p.status]}" to "${product_status_1.LABELS[want.status]}".`);
                    }
                    c.data.status = want.status;
                    c.diff.status = [p.status, want.status];
                }
                if (Object.keys(c.data).length === 0)
                    same++;
                else
                    changes.push(c);
            }
            for (const c of changes) {
                await tx.product.update({ where: { id: c.p.id }, data: c.data });
            }
        }, { timeout: 20_000 });
        if (changes.length)
            ctx.touched.any = true;
        for (const c of changes) {
            const parts = [];
            if (c.data.showPrice !== undefined)
                parts.push(`price ${c.data.showPrice ? 'shown' : 'hidden'}`);
            if (c.data.showRequest !== undefined)
                parts.push(`stock ${c.data.showRequest ? 'shown' : 'hidden'}`);
            if (c.data.availability !== undefined)
                parts.push(c.data.availability ? 'shown on storefront' : 'hidden from storefront');
            if (c.data.status)
                parts.push(`${product_status_1.LABELS[c.p.status]} → ${product_status_1.LABELS[c.data.status]}`);
            this.activity.record({
                action: c.data.status
                    ? 'product.status_changed'
                    : c.data.availability !== undefined
                        ? 'product.availability_changed'
                        : 'product.updated',
                entityType: 'product',
                entityId: c.p.id,
                entityLabel: c.p.title_en,
                summary: `Bulk status: ${c.p.title_en} — ${parts.join(', ')}`,
                actorId: ctx.actorId,
                diff: c.diff,
            });
        }
        const n = changes.length;
        return {
            row: row.row,
            status: n > 0 ? 'updated' : 'unchanged',
            changed: n,
            same,
            message: n > 0 ? `${n} product(s) updated.` : 'Already up to date.',
        };
    }
    async afterChunk(ctx) {
        try {
            await Promise.all([
                ...[...ctx.touched.sellKeys].map(([mk, ids]) => this.sellPrices.invalidateMany(mk, [...ids])),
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
        catch (e) {
            this.logger.error(`bulk actions: cache invalidation failed — views may be stale: ${e.message}`);
        }
        if (ctx.action === 'stock')
            void this.stockBands.applyAndPublish([...ctx.touched.skuIds], ctx.actorId);
    }
};
exports.BulkActionsService = BulkActionsService;
exports.BulkActionsService = BulkActionsService = BulkActionsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        storefront_publisher_service_1.StorefrontPublisherService,
        activity_service_1.ActivityService,
        sell_price_service_1.SellPriceService,
        sell_rules_service_1.SellRulesService,
        stock_band_service_1.StockBandService,
        authz_service_1.AuthzService,
        perishable_service_1.PerishableService])
], BulkActionsService);
async function moveTotals(tx, deltas) {
    for (const id of [...deltas.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
        const d = deltas.get(id);
        if (d !== 0)
            await tx.$executeRaw `UPDATE sku_list SET stock = stock + ${d} WHERE id = ${id}`;
    }
}
async function rollTraderPrices(tx, offers) {
    const products = new Set();
    for (const key of offers) {
        const [productId, countryId] = key.split(':').map(Number);
        const agg = await tx.productSku.aggregate({
            where: { productId, countryId, ownerKey: 0, saleType: 'dropshipping', active: true, deletedAt: null },
            _min: { traderPrice: true },
            _max: { traderPrice: true },
        });
        await tx.productCountryOffer.update({
            where: { productId_countryId: { productId, countryId } },
            data: { minTraderPrice: agg._min.traderPrice ?? null, maxTraderPrice: agg._max.traderPrice ?? null },
        });
        products.add(productId);
    }
    for (const productId of products) {
        const primary = await tx.productCountryOffer.findFirst({
            where: { productId, active: true, deletedAt: null },
            orderBy: [{ sortOrder: 'asc' }, { countryId: 'asc' }],
            select: { minTraderPrice: true, compareAtPrice: true },
        });
        await tx.product.update({
            where: { id: productId },
            data: { price: primary?.minTraderPrice ?? null, compareAtPrice: primary?.compareAtPrice ?? null },
        });
    }
}
//# sourceMappingURL=bulk-actions.service.js.map