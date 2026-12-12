"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.moveTotals = moveTotals;
exports.moveOfferUnits = moveOfferUnits;
exports.listIdsOf = listIdsOf;
exports.resolveOrCreate = resolveOrCreate;
exports.refreshFlags = refreshFlags;
exports.dropOrphans = dropOrphans;
exports.lockForAllocation = lockForAllocation;
const generated_1 = require("../prisma/catalog/generated");
const app_exception_1 = require("../common/errors/app.exception");
async function moveTotals(tx, deltas) {
    const merged = new Map();
    for (const [id, d] of deltas instanceof Map ? deltas.entries() : deltas) {
        merged.set(id, (merged.get(id) ?? 0) + d);
    }
    for (const id of [...merged.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
        const d = merged.get(id);
        if (d === 0)
            continue;
        await tx.$executeRaw `UPDATE sku_list SET stock = stock + ${d} WHERE id = ${id}`;
    }
}
async function moveOfferUnits(tx, moves) {
    const skuIds = moves.filter(([, d]) => d !== 0).map(([id]) => id);
    if (skuIds.length === 0)
        return;
    const rows = await tx.productSku.findMany({
        where: { id: { in: skuIds }, ownerKey: 0, active: true, deletedAt: null },
        select: { id: true, productId: true, countryId: true },
    });
    const delta = new Map();
    const byId = new Map(moves);
    for (const r of rows) {
        const k = `${r.productId}:${r.countryId}`;
        const cur = delta.get(k) ?? { productId: r.productId, countryId: r.countryId, d: 0 };
        cur.d += byId.get(r.id) ?? 0;
        delta.set(k, cur);
    }
    const ordered = [...delta.values()].sort((a, b) => a.productId - b.productId || a.countryId - b.countryId);
    for (const { productId, countryId, d } of ordered) {
        if (d === 0)
            continue;
        await tx.$executeRaw `
      UPDATE product_country_offers
         SET available_units = CAST(GREATEST(CAST(available_units AS SIGNED) + ${d}, 0) AS UNSIGNED)
       WHERE product_id = ${productId} AND country_id = ${countryId}`;
    }
}
async function listIdsOf(tx, skuIds) {
    if (skuIds.length === 0)
        return new Map();
    const rows = await tx.productSku.findMany({
        where: { id: { in: [...skuIds] } },
        select: { id: true, skuListId: true },
    });
    return new Map(rows.map((r) => [r.id, r.skuListId]));
}
async function resolveOrCreate(tx, args) {
    const code = args.code.trim();
    if (!code)
        throw app_exception_1.AppException.validation('A SKU code is required.');
    if (code.length > 64) {
        throw app_exception_1.AppException.validation(`SKU "${code.slice(0, 20)}…" is longer than 64 characters.`);
    }
    const found = await tx.skuList.findUnique({
        where: { countryId_code: { countryId: args.countryId, code } },
        select: { id: true, productId: true },
    });
    if (found) {
        if (found.productId !== args.productId) {
            throw app_exception_1.AppException.validation(`SKU "${code}" already belongs to product #${found.productId}. A code identifies one physical item — choose a different code.`);
        }
        const other = await tx.productSku.findFirst({
            where: { skuListId: found.id, deletedAt: null, varietyKey: { not: args.varietyKey } },
            select: { varietyKey: true },
        });
        if (other) {
            throw app_exception_1.AppException.validation(`SKU "${code}" is already used for a different variant (${other.varietyKey || 'no variant'}). Rows sharing a code must be the same item.`);
        }
        return found.id;
    }
    try {
        const created = await tx.skuList.create({
            data: { countryId: args.countryId, code, productId: args.productId, stock: 0 },
            select: { id: true },
        });
        return created.id;
    }
    catch (e) {
        if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
            return resolveOrCreate(tx, args);
        }
        throw e;
    }
}
async function refreshFlags(tx, ids) {
    const list = [...new Set(ids)];
    if (list.length === 0)
        return;
    await tx.$executeRaw `
    UPDATE sku_list l
       SET l.is_dropshipping = EXISTS (SELECT 1 FROM product_skus s
             WHERE s.sku_list_id = l.id AND s.deleted_at IS NULL AND s.sale_type = 'dropshipping'),
           l.is_services = EXISTS (SELECT 1 FROM product_skus s
             WHERE s.sku_list_id = l.id AND s.deleted_at IS NULL AND s.sale_type = 'wholesale')
     WHERE l.id IN (${generated_1.Prisma.join(list)})`;
}
async function dropOrphans(tx, ids) {
    const list = [...new Set(ids)];
    if (list.length === 0)
        return;
    const orphans = await tx.$queryRaw `
    SELECT l.id, l.code, l.stock FROM sku_list l
     WHERE l.id IN (${generated_1.Prisma.join(list)})
       AND NOT EXISTS (SELECT 1 FROM product_skus s WHERE s.sku_list_id = l.id)`;
    const holding = orphans.filter((o) => Number(o.stock) !== 0);
    if (holding.length > 0) {
        throw app_exception_1.AppException.validation(`SKU "${holding[0].code}" would be left with ${holding[0].stock} unallocated units and no owner. Allocate them before changing its code.`);
    }
    if (orphans.length > 0) {
        await tx.skuList.deleteMany({ where: { id: { in: orphans.map((o) => o.id) } } });
    }
}
async function lockForAllocation(tx, skuListIds) {
    const out = new Map();
    if (skuListIds.length === 0)
        return out;
    const ids = [...new Set(skuListIds)];
    const rows = await tx.$queryRaw `
    SELECT id, sku_list_id, stock, owner_key FROM product_skus
     WHERE sku_list_id IN (${generated_1.Prisma.join(ids)}) AND deleted_at IS NULL
     ORDER BY id FOR UPDATE`;
    const lists = await tx.$queryRaw `
    SELECT id, code, product_id, stock FROM sku_list
     WHERE id IN (${generated_1.Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
    for (const l of lists) {
        out.set(l.id, { code: l.code, productId: Number(l.product_id), total: Number(l.stock), rows: [] });
    }
    for (const r of rows) {
        out.get(r.sku_list_id)?.rows.push({
            skuId: r.id.toString(),
            stock: Number(r.stock),
            ownerKey: BigInt(r.owner_key),
        });
    }
    return out;
}
//# sourceMappingURL=sku-list.store.js.map