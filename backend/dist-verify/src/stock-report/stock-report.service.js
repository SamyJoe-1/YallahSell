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
var StockReportService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.StockReportService = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const stock_report_models_1 = require("./stock-report.models");
const stock_report_sql_1 = require("./stock-report.sql");
const int = (v) => Number(v ?? 0);
let StockReportService = class StockReportService {
    static { StockReportService_1 = this; }
    db;
    cache;
    static TTL = 6 * 60 * 60;
    static NS = 'reports';
    logger = new common_1.Logger(StockReportService_1.name);
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    async movements(input, args) {
        const scope = this.scopeOf(input);
        const sig = this.sig('mv', scope, {
            p: args.page,
            z: args.pageSize,
            sf: args.sortField,
            sd: args.sortDir,
        });
        const ver = await this.cache.version(StockReportService_1.NS);
        return this.cache.getOrLoad(`stk:mv:v${ver}:${sig}`, StockReportService_1.TTL, () => this.buildMovements(scope, args));
    }
    async buildMovements(scope, args) {
        const skuRows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT s.id
        FROM product_skus s
       WHERE ${(0, stock_report_sql_1.skuScopeWhere)(scope, { withLevel: true, merchantBroaden: 'viaOrders' })}
       LIMIT ${stock_report_sql_1.MOVEMENT_SKU_CAP + 1}
    `);
        const capped = skuRows.length > stock_report_sql_1.MOVEMENT_SKU_CAP;
        const skuIds = skuRows.slice(0, stock_report_sql_1.MOVEMENT_SKU_CAP).map((r) => r.id);
        const empty = {
            rows: [],
            total: 0,
            page: args.page,
            pageSize: args.pageSize,
            capped,
            unitsIn: 0,
            unitsOut: 0,
        };
        if (skuIds.length === 0)
            return empty;
        const idList = generated_1.Prisma.join(skuIds);
        const { from, to } = scope;
        const ordMatch = scope.orderIds && scope.orderIds.length
            ? generated_1.Prisma.sql `m.order_id IN (${generated_1.Prisma.join(scope.orderIds)})`
            : null;
        const moveScopeCol = ordMatch ? generated_1.Prisma.sql `(${ordMatch})` : generated_1.Prisma.sql `1`;
        const manualScopeCol = ordMatch ? generated_1.Prisma.sql `0` : generated_1.Prisma.sql `1`;
        const union = generated_1.Prisma.sql `
      SELECT m.sku_id AS sku_id, m.created_at AS at, 0 AS src, m.id AS row_id,
             m.qty AS qty, m.reason AS reason,
             m.order_id AS order_id,
             m.actor_id AS actor_id,
             o.merchant_id AS order_merchant_id,
             ${moveScopeCol} AS in_scope
        FROM order_stock_moves m
        JOIN orders o ON o.id = m.order_id
       WHERE m.sku_id IN (${idList}) AND m.created_at < ${to}
      UNION ALL
      SELECT CAST(a.entity_id AS UNSIGNED) AS sku_id, a.occurred_at AS at, 1 AS src, a.id AS row_id,
             (CAST(JSON_EXTRACT(a.diff_json,'$.stock[1]') AS SIGNED)
              - CAST(JSON_EXTRACT(a.diff_json,'$.stock[0]') AS SIGNED)) AS qty,
             'manual' AS reason, NULL AS order_id,
             a.actor_id AS actor_id,
             NULL AS order_merchant_id,
             ${manualScopeCol} AS in_scope
        FROM activity_log a
       WHERE a.entity_type = 'sku' AND a.action = 'sku.stock_changed'
         AND a.occurred_at < ${to}
         AND CAST(a.entity_id AS UNSIGNED) IN (${idList})
         AND JSON_VALID(a.diff_json)
         AND JSON_EXTRACT(a.diff_json,'$.stock[0]') IS NOT NULL
         AND (CAST(JSON_EXTRACT(a.diff_json,'$.stock[1]') AS SIGNED)
              - CAST(JSON_EXTRACT(a.diff_json,'$.stock[0]') AS SIGNED)) <> 0`;
        const offset = (args.page - 1) * args.pageSize;
        const orderBy = (0, stock_report_sql_1.moveOrderBy)(args.sortField, args.sortDir);
        const guardFor = (ids) => {
            if (ids.length === 0)
                return generated_1.Prisma.sql `AND 1 = 0`;
            const l = generated_1.Prisma.join(ids);
            return generated_1.Prisma.sql `AND (
             (u.src = 0 AND u.order_merchant_id IN (${l}))
             OR (u.src = 1 AND (s.merchant_id IN (${l}) OR s.owner_seller_id IN (${l})))
           )`;
        };
        const merchantGuard = generated_1.Prisma.sql `${scope.merchantId != null ? guardFor([scope.merchantId]) : generated_1.Prisma.empty} ${scope.agencyScope ? guardFor(scope.agencyScope.ids) : generated_1.Prisma.empty}`;
        const scoped = generated_1.Prisma.sql `
      SELECT * FROM (
        SELECT
          u.src AS src, u.row_id AS row_id, u.at AS at, u.sku_id AS sku_id,
          (u.in_scope = 1 ${merchantGuard}) AS in_scope,
          ${stock_report_sql_1.SKU_CODE_EXPR} AS sku_code, s.variety_json AS variety_json,
          s.product_id AS product_id, p.title_en AS product_title,
          c.code AS country_code,
          (${stock_report_sql_1.OWNERSHIP_EXPR}) AS ownership,
          usr.username AS owner_name,
          u.order_id AS order_id,
          COALESCE(NULLIF(TRIM(CONCAT_WS(' ', act.first_name, act.last_name)), ''), act.username) AS by_name,
          (${stock_report_sql_1.STATUS_AT_MOVE_EXPR}) AS status_at_move,
          CAST(u.qty AS SIGNED) AS qty,
          (CAST(s.stock AS SIGNED) - COALESCE(SUM(u.qty) OVER (
             PARTITION BY u.sku_id
             ORDER BY u.at DESC, u.src DESC, u.row_id DESC
             ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0)) AS stock_after
        FROM ( ${union} ) u
        JOIN product_skus s ON s.id = u.sku_id
        JOIN products p ON p.id = s.product_id
        JOIN countries c ON c.id = s.country_id
        LEFT JOIN users usr ON usr.id = COALESCE(s.merchant_id, s.owner_seller_id)
        LEFT JOIN users act ON act.id = u.actor_id
      ) w
      WHERE w.at >= ${from} AND w.in_scope = 1`;
        const [agg] = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT COUNT(*) AS n,
             COALESCE(SUM(CASE WHEN d.qty > 0 THEN d.qty ELSE 0 END), 0) AS units_in,
             COALESCE(SUM(CASE WHEN d.qty < 0 THEN -d.qty ELSE 0 END), 0) AS units_out
        FROM ( ${scoped} ) d
    `);
        const total = int(agg?.n);
        if (total === 0)
            return { ...empty, capped };
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT * FROM ( ${scoped} ) x
      ORDER BY ${orderBy}
      LIMIT ${args.pageSize} OFFSET ${offset}
    `);
        return {
            rows: rows.map((r) => {
                const qty = int(r.qty);
                return {
                    id: (int(r.src) === 1 ? 'adj-' : 'mv-') + r.row_id.toString(),
                    at: new Date(r.at).toISOString(),
                    skuId: r.sku_id.toString(),
                    skuCode: r.sku_code,
                    variety: varietyLabel(r.variety_json),
                    countryCode: r.country_code,
                    productId: String(int(r.product_id)),
                    productTitle: r.product_title,
                    ownership: r.ownership === 'MARKETPLACE'
                        ? stock_report_models_1.StockOwnership.MARKETPLACE
                        : stock_report_models_1.StockOwnership.MERCHANT,
                    ownerName: r.ownership === 'MARKETPLACE'
                        ? undefined
                        : (r.owner_name ?? undefined),
                    orderId: r.order_id ? r.order_id.toString() : undefined,
                    byName: scope.merchantId != null ? undefined : (r.by_name ?? 'System'),
                    statusAtMove: toMoveStatus(r.status_at_move),
                    changeKind: qty < 0 ? stock_report_models_1.StockChangeKind.DEC : stock_report_models_1.StockChangeKind.INC,
                    qty,
                    stockAfter: int(r.stock_after),
                };
            }),
            total,
            page: args.page,
            pageSize: args.pageSize,
            capped,
            unitsIn: int(agg?.units_in),
            unitsOut: int(agg?.units_out),
        };
    }
    async skus(input, args, staff = false) {
        const scope = this.scopeOf(input);
        const sig = this.sig('sk', scope, {
            p: args.page,
            z: args.pageSize,
            sf: args.sortField,
            sd: args.sortDir,
            st: staff,
        });
        const ver = await this.cache.version(StockReportService_1.NS);
        return this.cache.getOrLoad(`stk:sk:v${ver}:${sig}`, StockReportService_1.TTL, () => this.buildSkus(scope, args, staff));
    }
    async buildSkus(scope, args, staff) {
        const [tiles] = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT COUNT(*) AS total_all,
             COALESCE(SUM(s.stock), 0) AS total_stock,
             COALESCE(SUM(s.stock = 0), 0) AS out_of_stock,
             COALESCE(SUM(s.stock BETWEEN 1 AND 20), 0) AS low_stock
        FROM product_skus s
       WHERE ${(0, stock_report_sql_1.skuScopeWhere)(scope, { withLevel: false, merchantBroaden: 'viaMyProducts' })}
    `);
        const [cnt] = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT COUNT(*) AS n
        FROM product_skus s
       WHERE ${(0, stock_report_sql_1.skuScopeWhere)(scope, { withLevel: true, merchantBroaden: 'viaMyProducts' })}
    `);
        const total = int(cnt?.n);
        const offset = (args.page - 1) * args.pageSize;
        const rows = total === 0
            ? []
            : await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        s.id AS id, ${stock_report_sql_1.SKU_CODE_EXPR} AS code, s.variety_json AS variety_json,
        s.product_id AS product_id, p.title_en AS product_title,
        p.thumbnail AS product_thumbnail,
        p.slug AS product_slug, p.status AS product_status,
        p.availability AS product_availability,
        c.code AS country_code,
        (${stock_report_sql_1.OWNERSHIP_EXPR}) AS ownership,
        usr.username AS owner_name,
        s.stock AS stock, s.virtual_stock AS virtual_stock, s.stock_band AS stock_band,
        ${staff
                ? generated_1.Prisma.sql `sl.id AS sku_list_id, qa.id AS account_id,
        CASE WHEN qa.id IS NULL THEN NULL
             ELSE COALESCE(NULLIF(TRIM(qa.label), ''), CONCAT(qa.country_code, ' account #', qa.id)) END AS account_label`
                : generated_1.Prisma.sql `NULL AS sku_list_id, NULL AS account_id, NULL AS account_label`}
      FROM product_skus s
      JOIN products p ON p.id = s.product_id
      JOIN countries c ON c.id = s.country_id
      LEFT JOIN users usr ON usr.id = COALESCE(s.merchant_id, s.owner_seller_id)
      ${staff
                ? generated_1.Prisma.sql `LEFT JOIN sku_list sl ON sl.id = s.sku_list_id
      LEFT JOIN qs_accounts qa ON qa.id = sl.account_id`
                : generated_1.Prisma.empty}
      WHERE ${(0, stock_report_sql_1.skuScopeWhere)(scope, { withLevel: true, merchantBroaden: 'viaMyProducts' })}
      ORDER BY ${(0, stock_report_sql_1.skuOrderBy)(args.sortField, args.sortDir)}
      LIMIT ${args.pageSize} OFFSET ${offset}
    `);
        return {
            rows: rows.map((r) => ({
                skuId: r.id.toString(),
                skuCode: r.code,
                variety: varietyLabel(r.variety_json),
                countryCode: r.country_code,
                productId: String(int(r.product_id)),
                productTitle: r.product_title,
                productThumbnail: r.product_thumbnail ?? undefined,
                productSlug: r.product_slug,
                productStorefront: r.product_status !== 'accepted_admin'
                    ? undefined
                    : Number(r.product_availability)
                        ? 'public'
                        : 'private',
                ownership: r.ownership === 'MARKETPLACE'
                    ? stock_report_models_1.StockOwnership.MARKETPLACE
                    : stock_report_models_1.StockOwnership.MERCHANT,
                ownerName: r.ownership === 'MARKETPLACE'
                    ? undefined
                    : (r.owner_name ?? undefined),
                stock: int(r.stock),
                virtualStock: int(r.virtual_stock),
                band: toBand(r.stock_band),
                ...(staff
                    ? {
                        skuListId: r.sku_list_id != null ? String(r.sku_list_id) : undefined,
                        accountId: r.account_id != null ? int(r.account_id) : undefined,
                        accountLabel: r.account_label ?? undefined,
                    }
                    : {}),
            })),
            total,
            page: args.page,
            pageSize: args.pageSize,
            totalSkus: int(tiles?.total_all),
            outOfStock: int(tiles?.out_of_stock),
            lowStock: int(tiles?.low_stock),
            totalStock: int(tiles?.total_stock),
        };
    }
    async searchSkus(q, merchantId, agencyIds) {
        const term = `%${q.trim().replace(/[%_]/g, (m) => `\\${m}`)}%`;
        const ownIds = agencyIds ?? (merchantId != null ? [BigInt(merchantId)] : null);
        const scopeSql = ownIds
            ? generated_1.Prisma.sql `AND (s.merchant_id IN (${generated_1.Prisma.join(ownIds)}) OR s.owner_seller_id IN (${generated_1.Prisma.join(ownIds)}))`
            : generated_1.Prisma.empty;
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT s.sku_list_id AS id, ${stock_report_sql_1.SKU_CODE_EXPR} AS code, p.title_en AS product_title,
             s.variety_json AS variety_json
        FROM product_skus s
        JOIN products p ON p.id = s.product_id
       WHERE s.deleted_at IS NULL
         AND s.sku_list_id IS NOT NULL
         AND (${stock_report_sql_1.SKU_CODE_EXPR} LIKE ${term} OR p.title_en LIKE ${term})
         ${scopeSql}
       ORDER BY ${stock_report_sql_1.SKU_CODE_EXPR} ASC, s.id ASC
       LIMIT 200
    `);
        const seen = new Set();
        const out = [];
        for (const r of rows) {
            const id = r.id.toString();
            if (seen.has(id))
                continue;
            seen.add(id);
            out.push({
                id,
                code: r.code,
                productTitle: r.product_title,
                variety: varietyLabel(r.variety_json),
            });
            if (out.length === 20)
                break;
        }
        return out;
    }
    async searchProducts(q, merchantId, agencyIds) {
        const term = `%${q.trim().replace(/[%_]/g, (m) => `\\${m}`)}%`;
        const ownIds = agencyIds ?? (merchantId != null ? [BigInt(merchantId)] : null);
        const scopeSql = ownIds
            ? generated_1.Prisma.sql `AND EXISTS (
             SELECT 1 FROM product_skus s
              WHERE s.product_id = p.id
                AND s.deleted_at IS NULL
                AND (
                  s.merchant_id IN (${generated_1.Prisma.join(ownIds)})
                  OR s.owner_seller_id IN (${generated_1.Prisma.join(ownIds)})
                  OR (s.owner_key = 0 AND s.sale_type = 'dropshipping')
                ))`
            : generated_1.Prisma.empty;
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT p.id AS id, p.title_en AS title
        FROM products p
       WHERE p.deleted_at IS NULL
         AND (p.title_en LIKE ${term} OR p.title_ar LIKE ${term})
         ${scopeSql}
       ORDER BY p.title_en ASC
       LIMIT 20
    `);
        return rows.map((r) => ({ id: String(int(r.id)), title: r.title }));
    }
    scopeOf(input) {
        const scope = (0, stock_report_sql_1.toScope)(input);
        if (!(scope.from < scope.to)) {
            scope.to = new Date(scope.from.getTime() + 86_400_000);
        }
        return scope;
    }
    sig(kind, scope, page) {
        return (0, node_crypto_1.createHash)('sha1')
            .update(JSON.stringify({
            k: kind,
            f: scope.from.getTime(),
            t: scope.to.getTime(),
            cc: scope.countryIds ?? null,
            m: scope.merchantId?.toString() ?? null,
            ag: scope.agencyScope?.token ?? null,
            p: scope.productId?.toString() ?? null,
            sk: scope.skuIds?.map((s) => s.toString()) ?? null,
            oid: scope.orderIds ?? null,
            lvl: scope.stockLevel,
            ty: scope.saleType ?? null,
            ...page,
        }))
            .digest('hex');
    }
};
exports.StockReportService = StockReportService;
exports.StockReportService = StockReportService = StockReportService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], StockReportService);
function toMoveStatus(v) {
    switch (v) {
        case 'WFD':
            return stock_report_models_1.StockMoveStatus.WFD;
        case 'RETURNED':
            return stock_report_models_1.StockMoveStatus.RETURNED;
        case 'PENDING':
            return stock_report_models_1.StockMoveStatus.PENDING;
        case 'ARCHIVED':
            return stock_report_models_1.StockMoveStatus.ARCHIVED;
        default:
            return stock_report_models_1.StockMoveStatus.MANUAL;
    }
}
function toBand(v) {
    switch (v) {
        case 'out':
            return stock_report_models_1.StockBandGql.OUT;
        case 'critical':
            return stock_report_models_1.StockBandGql.CRITICAL;
        case 'low':
            return stock_report_models_1.StockBandGql.LOW;
        default:
            return stock_report_models_1.StockBandGql.OK;
    }
}
function prim(v) {
    return typeof v === 'string'
        ? v
        : typeof v === 'number' || typeof v === 'boolean'
            ? String(v)
            : '';
}
function varietyLabel(json) {
    if (!json)
        return undefined;
    try {
        const parsed = JSON.parse(json);
        if (!Array.isArray(parsed))
            return undefined;
        const parts = parsed
            .map((v) => {
            if (v && typeof v === 'object') {
                const rec = v;
                const label = rec.label;
                if (typeof label === 'string')
                    return label;
                if (label && typeof label === 'object') {
                    const l = label;
                    return prim(l.en) || prim(l.ar) || prim(Object.values(l)[0]);
                }
                return prim(rec.value) || prim(rec.v);
            }
            return prim(v);
        })
            .filter(Boolean);
        return parts.length ? parts.join(' · ') : undefined;
    }
    catch {
        return undefined;
    }
}
//# sourceMappingURL=stock-report.service.js.map