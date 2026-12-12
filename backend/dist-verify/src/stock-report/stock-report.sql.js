"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MOVEMENT_SKU_CAP = exports.STATUS_AT_MOVE_EXPR = exports.OWNERSHIP_EXPR = exports.SKU_CODE_EXPR = void 0;
exports.toScope = toScope;
exports.parseBound = parseBound;
exports.stockLevelSql = stockLevelSql;
exports.skuScopeWhere = skuScopeWhere;
exports.moveOrderBy = moveOrderBy;
exports.skuOrderBy = skuOrderBy;
const generated_1 = require("../prisma/catalog/generated");
const stock_report_models_1 = require("./stock-report.models");
function toScope(input) {
    return {
        from: parseBound(input.from, false),
        to: parseBound(input.to, true),
        countryIds: input.countryIds && input.countryIds.length
            ? [...input.countryIds].sort((a, b) => a - b)
            : undefined,
        merchantId: input.merchantId ? BigInt(input.merchantId) : undefined,
        agencyScope: input.agencyScope,
        productId: input.productId ? BigInt(input.productId) : undefined,
        skuIds: input.skuIds && input.skuIds.length
            ? input.skuIds.map((s) => BigInt(s))
            : undefined,
        orderIds: input.orderIds && input.orderIds.length
            ? [...new Set(input.orderIds)]
            : undefined,
        saleType: input.saleType ?? undefined,
        stockLevel: input.stockLevel ?? stock_report_models_1.StockLevelFilter.ALL,
    };
}
function parseBound(s, endOfDay) {
    const base = s.length > 10 ? s : `${s}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`;
    const iso = base.endsWith('Z') || base.includes('+') ? base : `${base}Z`;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime()))
        throw new Error(`Invalid date: ${s}`);
    return d;
}
function stockLevelSql(level) {
    switch (level) {
        case stock_report_models_1.StockLevelFilter.ALL:
            return null;
        case stock_report_models_1.StockLevelFilter.OUT:
            return generated_1.Prisma.sql `s.stock = 0`;
        case stock_report_models_1.StockLevelFilter.GT0:
            return generated_1.Prisma.sql `s.stock > 0`;
        case stock_report_models_1.StockLevelFilter.LT15:
            return generated_1.Prisma.sql `s.stock < 15`;
        case stock_report_models_1.StockLevelFilter.LT30:
            return generated_1.Prisma.sql `s.stock < 30`;
        case stock_report_models_1.StockLevelFilter.LT50:
            return generated_1.Prisma.sql `s.stock < 50`;
        case stock_report_models_1.StockLevelFilter.GT100:
            return generated_1.Prisma.sql `s.stock > 100`;
    }
}
function skuScopeWhere(scope, opts) {
    const parts = [generated_1.Prisma.sql `s.deleted_at IS NULL`];
    if (scope.countryIds && scope.countryIds.length) {
        parts.push(generated_1.Prisma.sql `s.country_id IN (${generated_1.Prisma.join(scope.countryIds)})`);
    }
    const ownerSets = [
        ...(scope.merchantId != null ? [[scope.merchantId]] : []),
        ...(scope.agencyScope ? [scope.agencyScope.ids] : []),
    ];
    for (const ids of ownerSets) {
        if (ids.length === 0) {
            parts.push(generated_1.Prisma.sql `1 = 0`);
            continue;
        }
        const list = generated_1.Prisma.join(ids);
        const direct = generated_1.Prisma.sql `s.merchant_id IN (${list}) OR s.owner_seller_id IN (${list})`;
        if (opts.merchantBroaden === 'viaOrders') {
            parts.push(generated_1.Prisma.sql `(${direct} OR EXISTS (
           SELECT 1 FROM order_stock_moves osm
             JOIN orders oo ON oo.id = osm.order_id
            WHERE osm.sku_id = s.id AND oo.merchant_id IN (${list})
        ))`);
        }
        else if (opts.merchantBroaden === 'viaMyProducts') {
            parts.push(generated_1.Prisma.sql `(${direct} OR EXISTS (
           SELECT 1 FROM my_products_skus mps
            WHERE mps.merchant_id IN (${list})
              AND mps.sku = ${exports.SKU_CODE_EXPR} AND mps.product_id = s.product_id
        ))`);
        }
        else {
            parts.push(generated_1.Prisma.sql `(${direct})`);
        }
    }
    if (scope.saleType) {
        parts.push(scope.saleType === stock_report_models_1.StockSaleTypeFilter.SERVICES
            ? generated_1.Prisma.sql `s.sale_type = 'wholesale'`
            : generated_1.Prisma.sql `s.sale_type = 'dropshipping'`);
    }
    if (scope.productId != null) {
        parts.push(generated_1.Prisma.sql `s.product_id = ${scope.productId}`);
    }
    if (scope.skuIds && scope.skuIds.length) {
        parts.push(generated_1.Prisma.sql `s.sku_list_id IN (${generated_1.Prisma.join(scope.skuIds)})`);
    }
    if (scope.orderIds && scope.orderIds.length) {
        parts.push(generated_1.Prisma.sql `EXISTS (SELECT 1 FROM order_items oi WHERE oi.sku_id = s.id AND oi.order_id IN (${generated_1.Prisma.join(scope.orderIds)}))`);
    }
    if (opts.withLevel) {
        const lvl = stockLevelSql(scope.stockLevel);
        if (lvl)
            parts.push(lvl);
    }
    return generated_1.Prisma.join(parts, ' AND ');
}
exports.SKU_CODE_EXPR = generated_1.Prisma.raw('(SELECT sl.code FROM sku_list sl WHERE sl.id = s.sku_list_id)');
exports.OWNERSHIP_EXPR = generated_1.Prisma.raw(`CASE WHEN s.owner_key = 0 AND s.sale_type = 'dropshipping' THEN 'MARKETPLACE' ELSE 'MERCHANT' END`);
exports.STATUS_AT_MOVE_EXPR = generated_1.Prisma.raw(`CASE u.reason
  WHEN 'confirm' THEN 'WFD'
  WHEN 'return'  THEN 'RETURNED'
  WHEN 'reset'   THEN 'PENDING'
  WHEN 'archive' THEN 'ARCHIVED'
  ELSE 'MANUAL' END`);
function moveOrderBy(field, dir) {
    const d = generated_1.Prisma.raw(dir === 'ASC' ? 'ASC' : 'DESC');
    switch (field) {
        case 'SKU':
            return generated_1.Prisma.sql `x.sku_code ${d}, x.at DESC`;
        case 'PRODUCT':
            return generated_1.Prisma.sql `x.product_title ${d}, x.at DESC`;
        case 'OWNERSHIP':
            return generated_1.Prisma.sql `x.ownership ${d}, x.at DESC`;
        case 'STATUS':
            return generated_1.Prisma.sql `x.status_at_move ${d}, x.at DESC`;
        case 'QTY':
            return generated_1.Prisma.sql `x.qty ${d}, x.at DESC`;
        case 'STOCK_AFTER':
            return generated_1.Prisma.sql `x.stock_after ${d}, x.at DESC`;
        case 'AT':
        default:
            return generated_1.Prisma.sql `x.at ${d}, x.src ${d}, x.row_id ${d}`;
    }
}
function skuOrderBy(field, dir) {
    const d = generated_1.Prisma.raw(dir === 'ASC' ? 'ASC' : 'DESC');
    switch (field) {
        case 'PRODUCT':
            return generated_1.Prisma.sql `p.title_en ${d}, ${exports.SKU_CODE_EXPR} ASC`;
        case 'OWNERSHIP':
            return generated_1.Prisma.sql `ownership ${d}, s.stock ASC`;
        case 'BAND':
            return generated_1.Prisma.sql `FIELD(s.stock_band,'out','critical','low','ok') ${d}, s.stock ASC`;
        case 'COUNTRY':
            return generated_1.Prisma.sql `c.code ${d}, s.stock ASC`;
        case 'STOCK':
            return generated_1.Prisma.sql `s.stock ${d}, ${exports.SKU_CODE_EXPR} ASC`;
        case 'SKU':
        default:
            return generated_1.Prisma.sql `${exports.SKU_CODE_EXPR} ${d}`;
    }
}
exports.MOVEMENT_SKU_CAP = 5000;
//# sourceMappingURL=stock-report.sql.js.map