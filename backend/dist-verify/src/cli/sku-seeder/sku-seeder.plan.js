"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stripCs = exports.listKey = exports.SKU_CODE_MAX = exports.SERVICES_MERCHANT_ID = void 0;
exports.laneOf = laneOf;
exports.describeProduct = describeProduct;
exports.planProduct = planProduct;
exports.SERVICES_MERCHANT_ID = '132';
exports.SKU_CODE_MAX = 64;
const listKey = (countryId, code) => `${countryId}|${code.toLowerCase()}`;
exports.listKey = listKey;
function laneOf(r) {
    if (r.saleType === 'dropshipping')
        return 'dropshipping';
    if (r.merchantId === exports.SERVICES_MERCHANT_ID)
        return 'services';
    return null;
}
const stripCs = (code) => code.replace(/^cs-/i, '');
exports.stripCs = stripCs;
function describeProduct(snap) {
    const counted = snap.rows.filter((r) => laneOf(r) !== null);
    const drop = counted.filter((r) => laneOf(r) === 'dropshipping');
    const svc = counted.filter((r) => laneOf(r) === 'services');
    return {
        productId: snap.productId,
        status: snap.found && !snap.deleted,
        type: drop.length > 0 && svc.length > 0 ? 'both' : drop.length > 0 ? 'dropshipping' : svc.length > 0 ? 'services' : 'none',
        skusCount: counted.length,
        variants: drop.length > 1 || svc.length > 1,
        skus: counted.map((r) => ({
            sku: r.code,
            stock: r.stock,
            type: laneOf(r),
            count: r.rowsOnCode,
            orders: r.orderCount > 0,
        })),
    };
}
const fail = (reason) => ({ pass: false, reason });
function codeProblem(snap, countryId, code, rowId, varietyKey, leaving) {
    if (!code)
        return 'a target SKU code would be empty';
    if (code.length > exports.SKU_CODE_MAX)
        return `target SKU "${code}" is longer than ${exports.SKU_CODE_MAX} characters`;
    const list = snap.lists[(0, exports.listKey)(countryId, code)];
    if (!list)
        return null;
    if (list.productId !== snap.productId)
        return `target SKU "${code}" already belongs to product #${list.productId}`;
    const others = list.seats.filter((s) => s.rowId !== rowId && !leaving.has(s.rowId));
    if (others.length > 0)
        return `target SKU "${code}" is already used by another row of this product`;
    if (list.seats.some((s) => s.varietyKey !== varietyKey))
        return `target SKU "${code}" is used for a different variant`;
    return null;
}
function planProduct(snap, csv) {
    if (!snap.found)
        return fail('Product does not exist');
    if (snap.deleted)
        return fail('Product is deleted');
    if (!Number.isInteger(csv.mega) || csv.mega < 0 || !Number.isInteger(csv.clickshare) || csv.clickshare < 0) {
        return fail('CSV stock is not a non-negative integer');
    }
    if (snap.rows.some((r) => r.sellerOwned))
        return fail('Product has seller-owned share rows');
    const drops = snap.rows.filter((r) => laneOf(r) === 'dropshipping');
    const svcs = snap.rows.filter((r) => laneOf(r) === 'services');
    const total = drops.length + svcs.length;
    if (total === 0)
        return fail('Product has no SKUs');
    if (drops.length > 1 || svcs.length > 1) {
        return fail(`Has variants (${drops.length} drop-shipping + ${svcs.length} services SKUs; max 1 per type)`);
    }
    if (snap.productOrderCount > 0)
        return fail(`Linked to ${snap.productOrderCount} active order(s)`);
    const drop = drops[0] ?? null;
    const svc = svcs[0] ?? null;
    const counted = [drop, svc].filter((r) => r !== null);
    if (new Set(counted.map((r) => r.countryId)).size > 1)
        return fail('SKUs sit in different countries');
    const countryId = counted[0].countryId;
    if (new Set(counted.map((r) => r.varietyKey)).size > 1)
        return fail('The two SKUs are different variants');
    const base = (0, exports.stripCs)((drop ?? svc).code.trim());
    const dropTarget = base;
    const svcTarget = `CS-${base}`;
    const varietyKey = counted[0].varietyKey;
    if (drop && svc &&
        drop.code.toLowerCase() !== dropTarget.toLowerCase() &&
        svc.code.toLowerCase() === dropTarget.toLowerCase() &&
        drop.code.toLowerCase() === svcTarget.toLowerCase()) {
        return fail('Drop and services codes are swapped — needs a manual fix');
    }
    const ops = [];
    const notes = [];
    const leaving = new Set();
    if (drop && drop.code !== dropTarget) {
        const p = codeProblem(snap, countryId, dropTarget, drop.id, varietyKey, leaving);
        if (p)
            return fail(p);
        ops.push({ kind: 'rename', lane: 'dropshipping', rowId: drop.id, from: drop.code, to: dropTarget });
        leaving.add(drop.id);
    }
    if (svc && svc.code !== svcTarget) {
        const p = codeProblem(snap, countryId, svcTarget, svc.id, varietyKey, leaving);
        if (p)
            return fail(p);
        ops.push({ kind: 'rename', lane: 'services', rowId: svc.id, from: svc.code, to: svcTarget });
        leaving.add(svc.id);
    }
    if (!svc) {
        const p = codeProblem(snap, countryId, svcTarget, null, varietyKey, leaving);
        if (p)
            return fail(p);
        const price = drop.traderPrice;
        if (price === null)
            notes.push('NO TRADER PRICE on the source row: services SKU created without price, show_price=false');
        ops.push({ kind: 'create', lane: 'services', code: svcTarget, template: drop, traderPrice: price, showPrice: price === null ? false : drop.showPrice });
    }
    if (!drop) {
        const p = codeProblem(snap, countryId, dropTarget, null, varietyKey, leaving);
        if (p)
            return fail(p);
        const price = svc.traderPrice;
        if (price === null)
            notes.push('NO TRADER PRICE: drop-shipping SKU created at 0.00 (DB requires one), show_price=false — price it');
        ops.push({ kind: 'create', lane: 'dropshipping', code: dropTarget, template: svc, traderPrice: price ?? '0.00', showPrice: price === null ? false : svc.showPrice });
    }
    for (const [lane, row, target] of [
        ['dropshipping', drop, csv.mega],
        ['services', svc, csv.clickshare],
    ]) {
        if (row && !row.active)
            ops.push({ kind: 'activate', lane });
        if (!row || row.stock !== target || row.virtualStock !== target || row.onRequest) {
            ops.push({ kind: 'stock', lane, target });
        }
    }
    return {
        pass: true,
        ops,
        final: { dropCode: dropTarget, svcCode: svcTarget, dropStock: csv.mega, svcStock: csv.clickshare },
        notes,
        alreadyDone: ops.length === 0,
    };
}
//# sourceMappingURL=sku-seeder.plan.js.map