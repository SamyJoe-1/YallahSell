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
var QsStockSyncService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.QsStockSyncService = void 0;
const node_crypto_1 = require("node:crypto");
const common_1 = require("@nestjs/common");
const generated_1 = require("../prisma/catalog/generated");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const admin_product_service_1 = require("../admin/admin.product.service");
const activity_service_1 = require("../activity/activity.service");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const sku_list_math_1 = require("../sku-list/sku-list.math");
const sku_list_store_1 = require("../sku-list/sku-list.store");
const qs_account_router_service_1 = require("./qs-account-router.service");
let QsStockSyncService = class QsStockSyncService {
    static { QsStockSyncService_1 = this; }
    db;
    router;
    products;
    activity;
    cache;
    logger = new common_1.Logger(QsStockSyncService_1.name);
    static BATCH_MAX = 100;
    static PLAN_TTL_SEC = 30 * 60;
    constructor(db, router, products, activity, cache) {
        this.db = db;
        this.router = router;
        this.products = products;
        this.activity = activity;
        this.cache = cache;
    }
    static planKey(scanId, chunk) {
        return `qs:scan:${scanId}:${chunk}`;
    }
    async plan() {
        const rows = await this.db.$queryRaw `
      SELECT l.id
        FROM sku_list l
        JOIN products p ON p.id = l.product_id
       WHERE p.deleted_at IS NULL AND p.status = 'accepted_admin'
         AND EXISTS (SELECT 1 FROM product_skus s
                      WHERE s.sku_list_id = l.id AND s.deleted_at IS NULL)
       ORDER BY l.id`;
        return { skuListIds: rows.map((r) => r.id.toString()), scanId: (0, node_crypto_1.randomUUID)() };
    }
    async listIdForSku(skuId) {
        if (!/^\d+$/.test(skuId))
            throw app_exception_1.AppException.validation('Bad SKU id.');
        const r = await this.db.productSku.findUnique({
            where: { id: BigInt(skuId) },
            select: { skuListId: true },
        });
        if (!r)
            throw app_exception_1.AppException.notFound('That SKU does not exist.');
        return r.skuListId.toString();
    }
    async scan(skuListIds, scanId, chunk, actorId) {
        if (!/^[0-9a-f-]{36}$/.test(scanId))
            throw app_exception_1.AppException.validation('Bad scan id.');
        const { outcomes, items, links } = await this.evaluate(skuListIds, { bulk: true });
        await this.writeLinks(links);
        const key = QsStockSyncService_1.planKey(scanId, chunk);
        const stored = { actorId: actorId.toString(), items };
        await this.cache.set(key, stored, QsStockSyncService_1.PLAN_TTL_SEC);
        if (items.length > 0 && !(await this.cache.get(key))) {
            throw app_exception_1.AppException.validation('The scan could not be held (cache unavailable). Nothing was changed — try again.');
        }
        return outcomes;
    }
    async applyScan(scanId, chunk, actorId) {
        const plan = await this.cache.get(QsStockSyncService_1.planKey(scanId, chunk));
        if (!plan) {
            throw app_exception_1.AppException.validation('This scan expired or was not found. Nothing was changed — scan again.');
        }
        if (plan.actorId !== actorId.toString()) {
            throw app_exception_1.AppException.forbidden('That scan belongs to someone else.');
        }
        const out = [];
        for (const item of plan.items)
            out.push(await this.applyItem(item, actorId));
        await this.cache.del(QsStockSyncService_1.planKey(scanId, chunk));
        return out;
    }
    async syncOne(skuListId, actorId) {
        const { outcomes, items, links } = await this.evaluate([skuListId], { bulk: false });
        await this.writeLinks(links);
        const done = [];
        for (const o of outcomes) {
            const item = items.find((i) => i.skuListId === o.skuListId);
            done.push(item ? await this.applyItem(item, actorId) : o);
        }
        return done;
    }
    async evaluate(skuListIds, opts) {
        const ids = [...new Set(skuListIds.filter((s) => /^\d+$/.test(s)))].map((s) => BigInt(s));
        if (ids.length === 0)
            return { outcomes: [], items: [], links: [] };
        if (ids.length > QsStockSyncService_1.BATCH_MAX) {
            throw app_exception_1.AppException.validation(`At most ${QsStockSyncService_1.BATCH_MAX} SKUs per batch.`);
        }
        const lists = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT l.id, l.product_id, l.code, l.stock, p.title_en AS product_title,
             p.status AS product_status, p.deleted_at AS product_deleted_at,
             c.code AS country_code, l.account_id AS account_id
        FROM sku_list l
        JOIN products p ON p.id = l.product_id
        JOIN countries c ON c.id = l.country_id
       WHERE l.id IN (${generated_1.Prisma.join(ids)})`);
        const owners = await this.db.productSku.findMany({
            where: { skuListId: { in: ids }, deletedAt: null },
            select: { id: true, skuListId: true, stock: true, virtualStock: true, ownerKey: true },
            orderBy: { id: 'asc' },
        });
        const ownersOf = new Map();
        for (const o of owners) {
            const k = o.skuListId.toString();
            ownersOf.set(k, [...(ownersOf.get(k) ?? []), o]);
        }
        const outcomes = [];
        const items = [];
        const links = [];
        const base = (l) => {
            const own = ownersOf.get(l.id.toString()) ?? [];
            const total = Number(l.stock);
            return {
                skuListId: l.id.toString(),
                skuId: own.length === 1 ? own[0].id.toString() : '',
                productId: String(l.product_id),
                skuCode: l.code,
                productTitle: l.product_title,
                countryCode: l.country_code,
                accountId: null,
                before: total,
                qsQuantity: null,
                after: null,
                owners: own.length,
                unallocated: total - own.reduce((a, o) => a + o.stock, 0),
                status: 'skipped',
                message: '',
            };
        };
        const live = [];
        for (const l of lists) {
            const o = base(l);
            if (l.product_deleted_at)
                outcomes.push({ ...o, message: 'Archived — not scanned.' });
            else if (opts.bulk && l.product_status !== 'accepted_admin') {
                outcomes.push({ ...o, message: 'Product is not an approved admin product.' });
            }
            else if (o.owners === 0)
                outcomes.push({ ...o, message: 'No live owner row.' });
            else
                live.push(l);
        }
        const seen = new Set(lists.map((l) => l.id.toString()));
        for (const id of ids) {
            if (!seen.has(id.toString())) {
                outcomes.push({
                    skuListId: id.toString(), skuId: '', productId: '', skuCode: '', productTitle: '',
                    countryCode: '', accountId: null, before: null, qsQuantity: null, after: null,
                    owners: 0, unallocated: null, status: 'skipped', message: 'SKU no longer exists.',
                });
            }
        }
        const byCountry = new Map();
        for (const l of live)
            byCountry.set(l.country_code, [...(byCountry.get(l.country_code) ?? []), l]);
        for (const [country, list] of byCountry) {
            const accounts = await this.router.accountsFor(country);
            if (accounts.length === 0) {
                if (!opts.bulk) {
                    for (const l of list) {
                        outcomes.push({ ...base(l), status: 'no_account', message: `No QS account is enabled for ${country}.` });
                    }
                }
                continue;
            }
            const qs = await this.router.resolveQuantities(accounts, list.map((l) => l.code));
            for (const l of list) {
                const o = base(l);
                const q = qs.get(l.code);
                if (!q || !q.found) {
                    outcomes.push({
                        ...o,
                        status: q?.down ? 'qs_error' : 'not_found',
                        message: q?.message ?? 'Inventory not found on QS',
                    });
                    continue;
                }
                if (Number(l.account_id ?? 0) !== q.accountId) {
                    links.push({ skuListId: l.id.toString(), accountId: q.accountId });
                }
                const own = ownersOf.get(l.id.toString()) ?? [];
                const total = Number(l.stock);
                const decision = (0, sku_list_math_1.planSync)(total, own.map((r) => ({ skuId: r.id.toString(), stock: r.stock })), q.available);
                const target = decision.kind === 'single' ? decision.to : decision.totalTo;
                const withQs = { ...o, accountId: q.accountId, qsQuantity: target };
                const sole = own[0];
                const editableSingle = decision.kind === 'single' && sole.ownerKey === 0n;
                if (editableSingle) {
                    if (sole.stock === target && total === target) {
                        outcomes.push({ ...withQs, after: target, unallocated: 0, status: 'unchanged', message: 'Already matches QS.' });
                        continue;
                    }
                    items.push({
                        skuListId: l.id.toString(), productId: Number(l.product_id), code: l.code, accountId: q.accountId,
                        qs: target, kind: 'single', listTotal: total, ownerCount: 1,
                        rowId: sole.id.toString(), rowStock: sole.stock, rowVirtual: sole.virtualStock,
                    });
                    outcomes.push({
                        ...withQs, after: target, unallocated: 0, status: 'will_update',
                        message: `${sole.stock} → ${target}`,
                    });
                    continue;
                }
                const pooledUn = target - own.reduce((a, r) => a + r.stock, 0);
                if (total === target) {
                    outcomes.push({
                        ...withQs, after: target, unallocated: o.unallocated,
                        status: (o.unallocated ?? 0) !== 0 ? 'will_allocate' : 'unchanged',
                        message: (o.unallocated ?? 0) !== 0
                            ? `Total already matches QS — ${o.unallocated} units still to allocate.`
                            : 'Already matches QS.',
                    });
                    continue;
                }
                items.push({
                    skuListId: l.id.toString(), productId: Number(l.product_id), code: l.code, accountId: q.accountId,
                    qs: target, kind: 'pooled', listTotal: total, ownerCount: own.length,
                });
                outcomes.push({
                    ...withQs, after: target, unallocated: pooledUn,
                    status: pooledUn !== 0 ? 'will_allocate' : 'will_update',
                    message: pooledUn !== 0
                        ? `${total} → ${target} — ${own.length} owners share this SKU: ${pooledUn > 0 ? '+' : ''}${pooledUn} to allocate.`
                        : `${total} → ${target}`,
                });
            }
        }
        return { outcomes, items, links };
    }
    async writeLinks(links) {
        for (const k of links) {
            await this.db.$executeRaw `
        UPDATE sku_list SET account_id = ${k.accountId}
         WHERE id = ${BigInt(k.skuListId)}
           AND (account_id IS NULL OR account_id <> ${k.accountId})`;
        }
        if (links.length > 0)
            void this.cache.bumpVersion('reports');
    }
    async applyItem(item, actorId) {
        const meta = await this.db.$queryRaw `SELECT p.title_en AS product_title, c.code AS country_code
        FROM sku_list l JOIN products p ON p.id = l.product_id JOIN countries c ON c.id = l.country_id
       WHERE l.id = ${BigInt(item.skuListId)}`;
        const base = {
            skuListId: item.skuListId,
            skuId: item.rowId ?? '',
            productId: String(item.productId),
            skuCode: item.code,
            productTitle: meta[0]?.product_title ?? '',
            countryCode: meta[0]?.country_code ?? '',
            accountId: item.accountId,
            before: item.listTotal,
            qsQuantity: item.qs,
            after: null,
            owners: item.ownerCount,
            unallocated: null,
            status: 'conflict',
            message: '',
        };
        try {
            if (item.kind === 'single') {
                await this.products.adjustStock(item.productId, {
                    skuId: item.rowId,
                    stock: item.qs,
                    virtualStock: Math.max(0, (item.rowVirtual ?? 0) + (item.qs - (item.rowStock ?? 0))),
                    expectedStock: item.rowStock ?? 0,
                    reason: `QS sync (account #${item.accountId})`,
                }, actorId, { totalTo: item.qs });
                return { ...base, after: item.qs, unallocated: 0, status: 'updated', message: `${item.rowStock} → ${item.qs}` };
            }
            const after = await this.db.$transaction(async (tx) => {
                const locked = (await (0, sku_list_store_1.lockForAllocation)(tx, [BigInt(item.skuListId)])).get(BigInt(item.skuListId));
                if (!locked)
                    throw app_exception_1.AppException.notFound('SKU vanished.');
                if (locked.total !== item.listTotal)
                    throw app_exception_1.AppException.conflict('moved while');
                await tx.skuList.update({ where: { id: BigInt(item.skuListId) }, data: { stock: item.qs } });
                return item.qs - locked.rows.reduce((a, r) => a + r.stock, 0);
            });
            this.activity.record({
                action: 'sku_list.stock_changed',
                entityType: 'sku_list',
                entityId: item.skuListId,
                entityLabel: item.code,
                summary: `${item.code}: physical stock ${item.listTotal} → ${item.qs} — QS sync (account #${item.accountId})`,
                actorId,
                diff: { stock: [item.listTotal, item.qs] },
            });
            void Promise.all([
                this.cache.bumpVersion('catalog'),
                this.cache.bumpVersion('admincount'),
                this.cache.bumpVersion('reports'),
                this.cache.bumpVersion('sellcfg'),
            ]);
            return {
                ...base,
                after: item.qs,
                unallocated: after,
                status: after !== 0 ? 'unallocated' : 'updated',
                message: after !== 0
                    ? `${item.listTotal} → ${item.qs} — ${item.ownerCount} owners share this SKU: ${after > 0 ? '+' : ''}${after} to allocate.`
                    : `${item.listTotal} → ${item.qs}`,
            };
        }
        catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            this.logger.warn(`stock sync ${item.code}: ${msg}`);
            const conflict = /moved while/.test(msg);
            return {
                ...base,
                status: conflict ? 'conflict' : 'qs_error',
                message: conflict
                    ? 'Stock changed after the scan — skipped. Scan again.'
                    : 'Could not write the new stock.',
            };
        }
    }
};
exports.QsStockSyncService = QsStockSyncService;
exports.QsStockSyncService = QsStockSyncService = QsStockSyncService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        qs_account_router_service_1.QsAccountRouter,
        admin_product_service_1.AdminProductService,
        activity_service_1.ActivityService,
        cache_service_1.CacheService])
], QsStockSyncService);
//# sourceMappingURL=qs-stock-sync.service.js.map