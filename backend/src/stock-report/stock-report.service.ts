import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import {
  StockBandGql,
  StockChangeKind,
  StockMovementPageModel,
  StockMovementQueryArgs,
  StockOwnership,
  StockMoveStatus,
  StockReportFilterInput,
  StockSkuPageModel,
  StockSkuQueryArgs,
} from './stock-report.models';
import {
  MOVEMENT_SKU_CAP,
  OWNERSHIP_EXPR,
  SKU_CODE_EXPR,
  STATUS_AT_MOVE_EXPR,
  PURCHASE_REASON_EXPR,
  StockScope,
  moveOrderBy,
  skuOrderBy,
  skuScopeWhere,
  toScope,
} from './stock-report.sql';

/** Raw integer columns come back as BigInt via the mariadb driver. */
const int = (v: unknown): number => Number(v ?? 0);

interface MoveSqlRow {
  src: number | bigint;
  row_id: bigint;
  at: Date;
  sku_id: bigint;
  sku_code: string;
  variety_json: string | null;
  product_id: number | bigint;
  product_title: string;
  country_code: string;
  ownership: string;
  owner_name: string | null;
  order_id: bigint | null;
  purchase_id: string | null;
  by_name: string | null;
  status_at_move: string;
  qty: number | bigint;
  stock_after: number | bigint;
}

interface SkuSqlRow {
  id: bigint;
  code: string;
  variety_json: string | null;
  product_id: number | bigint;
  product_title: string;
  product_thumbnail: string | null;
  product_slug: string;
  product_status: string;
  product_availability: number | bigint | boolean;
  country_code: string;
  ownership: string;
  owner_name: string | null;
  stock: number | bigint;
  virtual_stock: number | bigint;
  stock_band: string;
  sku_list_id: bigint | null;
  account_id: number | bigint | null;
  account_label: string | null;
}

/**
 * Stock Management — the two table views (Reports section).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CACHE POLICY (doctrine §5.1)
 * ─────────────────────────────────────────────────────────────────────────────
 *   stk:mv:v{ver}:{sig}   one movement page (filter + page + sort). TTL 6h.
 *   stk:sk:v{ver}:{sig}    one SKU roster page. TTL 6h.
 *   ver:reports            SHARED with `/reports` — every order write already
 *                          bumps it (transition / reset / create / import /
 *                          ingest), and stock only ever moves on one of those
 *                          or on a manual `adjustStock` (which bumps it too).
 *
 * COMBINATORIAL tier: the key space is one key per (filter × page × sort)
 * combination, so the 6h TTL is doing real work reclaiming cold keys.
 *
 * SCOPE: the resolver forces `merchantId` for a `reports.viewOwn` caller before
 * the filter reaches here, so this service just filters on it either way.
 */
@Injectable()
export class StockReportService {
  private static readonly TTL = 6 * 60 * 60;
  static readonly NS = 'reports';
  private readonly logger = new Logger(StockReportService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  // ── movement ledger ──────────────────────────────────────────────────────

  async movements(
    input: StockReportFilterInput,
    args: StockMovementQueryArgs,
  ): Promise<StockMovementPageModel> {
    const scope = this.scopeOf(input);
    const sig = this.sig('mv', scope, {
      p: args.page,
      z: args.pageSize,
      sf: args.sortField,
      sd: args.sortDir,
    });
    const ver = await this.cache.version(StockReportService.NS);
    return this.cache.getOrLoad(
      `stk:mv:v${ver}:${sig}`,
      StockReportService.TTL,
      () => this.buildMovements(scope, args),
    );
  }

  private async buildMovements(
    scope: StockScope,
    args: StockMovementQueryArgs,
  ): Promise<StockMovementPageModel> {
    // 1 — resolve the filtered SKU set from the small, indexed table first.
    // `viaOrders`: a merchant sees a SKU here the moment one of HIS orders
    // moved it — marketplace/drop-shipping stock included, not just SKUs he
    // is attributed on directly. See `skuScopeWhere`'s doc for why.
    const skuRows = await this.db.$queryRaw<{ id: bigint }[]>(Prisma.sql`
      SELECT s.id
        FROM product_skus s
       WHERE ${skuScopeWhere(scope, { withLevel: true, merchantBroaden: 'viaOrders' })}
       LIMIT ${MOVEMENT_SKU_CAP + 1}
    `);
    const capped = skuRows.length > MOVEMENT_SKU_CAP;
    const skuIds = skuRows.slice(0, MOVEMENT_SKU_CAP).map((r) => r.id);

    const empty: StockMovementPageModel = {
      rows: [],
      total: 0,
      page: args.page,
      pageSize: args.pageSize,
      capped,
      unitsIn: 0,
      unitsOut: 0,
    };
    if (skuIds.length === 0) return empty;

    const idList = Prisma.join(skuIds);
    const { from, to } = scope;

    // Order-id search. `inScope` marks whether a row survives it — computed, not
    // filtered, so the running-balance walk still sees EVERY move of the SKU
    // (a walk over a subset would report the wrong "stock after"). A manual
    // correction has no order, so it drops out whenever an order filter is set.
    const ordMatch =
      scope.orderIds && scope.orderIds.length
        ? Prisma.sql`m.order_id IN (${Prisma.join(scope.orderIds)})`
        : null;
    const moveScopeCol = ordMatch ? Prisma.sql`(${ordMatch})` : Prisma.sql`1`;
    const manualScopeCol = ordMatch ? Prisma.sql`0` : Prisma.sql`1`;

    // Signed-delta rows from BOTH sources. Manual corrections read the
    // before/after pair out of `diff_json`, guarded by JSON_VALID so a
    // malformed row degrades to "skipped", never throws. `< to` only here; the
    // `>= from` lower bound is applied AFTER the balance walk (older rows can
    // never be "newer than" a displayed one, so post-filtering is exact).
    //
    // `order_merchant_id` rides along ONLY so the merchant row-guard below can
    // read it without a second join to `orders` — a manual correction has no
    // order, so it is NULL there and the guard falls back to SKU ownership.
    const union = Prisma.sql`
      SELECT m.sku_id AS sku_id, m.created_at AS at, 0 AS src, m.id AS row_id,
             m.qty AS qty, m.reason AS reason,
             m.order_id AS order_id,
             m.actor_id AS actor_id,
             o.merchant_id AS order_merchant_id,
             ${moveScopeCol} AS in_scope,
             NULL AS purchase_id
        FROM order_stock_moves m
        JOIN orders o ON o.id = m.order_id
       WHERE m.sku_id IN (${idList}) AND m.created_at < ${to}
      UNION ALL
      SELECT CAST(a.entity_id AS UNSIGNED) AS sku_id, a.occurred_at AS at, 1 AS src, a.id AS row_id,
             (CAST(JSON_EXTRACT(a.diff_json,'$.stock[1]') AS SIGNED)
              - CAST(JSON_EXTRACT(a.diff_json,'$.stock[0]') AS SIGNED)) AS qty,
             ${PURCHASE_REASON_EXPR} AS reason, NULL AS order_id,
             a.actor_id AS actor_id,
             NULL AS order_merchant_id,
             ${manualScopeCol} AS in_scope,
             JSON_UNQUOTE(JSON_EXTRACT(a.diff_json,'$.purchase[1]')) AS purchase_id
        FROM activity_log a
       WHERE a.entity_type = 'sku' AND a.action = 'sku.stock_changed'
         AND a.occurred_at < ${to}
         AND CAST(a.entity_id AS UNSIGNED) IN (${idList})
         AND JSON_VALID(a.diff_json)
         AND JSON_EXTRACT(a.diff_json,'$.stock[0]') IS NOT NULL
         AND (CAST(JSON_EXTRACT(a.diff_json,'$.stock[1]') AS SIGNED)
              - CAST(JSON_EXTRACT(a.diff_json,'$.stock[0]') AS SIGNED)) <> 0`;

    const offset = (args.page - 1) * args.pageSize;
    const orderBy = moveOrderBy(args.sortField, args.sortDir);

    // The candidate SKU set above was broadened (`viaOrders`) to include
    // marketplace SKUs the merchant has touched — but OTHER merchants/
    // marketers may have moved the SAME shared SKU. A guard at row level, not
    // just at the SKU-set level, is what stops their moves leaking into this
    // merchant's ledger: an order-driven row is his iff HIS order made it
    // (`order_merchant_id`); a manual correction (no order) stays gated by
    // direct SKU ownership, exactly as before this fix.
    const guardFor = (ids: bigint[]): Prisma.Sql => {
      if (ids.length === 0) return Prisma.sql`AND 1 = 0`;
      const l = Prisma.join(ids);
      return Prisma.sql`AND (
             (u.src = 0 AND u.order_merchant_id IN (${l}))
             OR (u.src = 1 AND (s.merchant_id IN (${l}) OR s.owner_seller_id IN (${l})))
           )`;
    };
    const merchantGuard = Prisma.sql`${scope.merchantId != null ? guardFor([scope.merchantId]) : Prisma.empty} ${scope.agencyScope ? guardFor(scope.agencyScope.ids) : Prisma.empty}`;

    // One derived table: the balance walk over the full move history, then the
    // window + order-id filter. `total`, tiles and the page all read from it.
    const scoped = Prisma.sql`
      SELECT * FROM (
        SELECT
          u.src AS src, u.row_id AS row_id, u.at AS at, u.sku_id AS sku_id,
          (u.in_scope = 1 ${merchantGuard}) AS in_scope,
          ${SKU_CODE_EXPR} AS sku_code, s.variety_json AS variety_json,
          s.product_id AS product_id, p.title_en AS product_title,
          c.code AS country_code,
          (${OWNERSHIP_EXPR}) AS ownership,
          usr.username AS owner_name,
          u.order_id AS order_id, u.purchase_id AS purchase_id,
          COALESCE(NULLIF(TRIM(CONCAT_WS(' ', act.first_name, act.last_name)), ''), act.username) AS by_name,
          (${STATUS_AT_MOVE_EXPR}) AS status_at_move,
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

    // 2 — count + headline tiles.
    const [agg] = await this.db.$queryRaw<
      { n: bigint; units_in: bigint; units_out: bigint }[]
    >(Prisma.sql`
      SELECT COUNT(*) AS n,
             COALESCE(SUM(CASE WHEN d.qty > 0 THEN d.qty ELSE 0 END), 0) AS units_in,
             COALESCE(SUM(CASE WHEN d.qty < 0 THEN -d.qty ELSE 0 END), 0) AS units_out
        FROM ( ${scoped} ) d
    `);
    const total = int(agg?.n);
    if (total === 0) return { ...empty, capped };

    // 3 — the page.
    const rows = await this.db.$queryRaw<MoveSqlRow[]>(Prisma.sql`
      SELECT * FROM ( ${scoped} ) x
      ORDER BY ${orderBy}
      LIMIT ${args.pageSize} OFFSET ${offset}
    `);

    return {
      rows: rows.map((r) => {
        const qty = int(r.qty);
        return {
          id: (int(r.src) === 1 ? 'adj-' : 'mv-') + r.row_id.toString(),
          // ISO string, not the raw driver `Date` — the whole page is stored in
          // Redis and a `Date` does not survive JSON round-trip (see the model).
          at: new Date(r.at).toISOString(),
          skuId: r.sku_id.toString(),
          skuCode: r.sku_code,
          variety: varietyLabel(r.variety_json),
          countryCode: r.country_code,
          productId: String(int(r.product_id)),
          productTitle: r.product_title,
          ownership:
            r.ownership === 'MARKETPLACE'
              ? StockOwnership.MARKETPLACE
              : StockOwnership.MERCHANT,
          ownerName:
            r.ownership === 'MARKETPLACE'
              ? undefined
              : (r.owner_name ?? undefined),
          orderId: r.order_id ? r.order_id.toString() : undefined,
          // Who DID it. Staff only — a merchant's ledger never names the staff
          // member (or another party) behind a move. No actor = automatic.
          byName:
            scope.merchantId != null ? undefined : (r.by_name ?? 'System'),
          statusAtMove: toMoveStatus(r.status_at_move),
          // 145: the purchase order's number is ours. A merchant's or agency's
          // ledger (or staff looking through one) gets the word only.
          purchaseRef:
            r.purchase_id && scope.merchantId == null && !scope.agencyScope
              ? `YS-${r.purchase_id}`
              : undefined,
          changeKind: qty < 0 ? StockChangeKind.DEC : StockChangeKind.INC,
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

  // ── SKU roster ───────────────────────────────────────────────────────────

  /**
   * `staff` = the caller holds `reports.view`. It is part of the cache key (a
   * viewer-dependent payload is KEYED, never skipped — §5.1) and it is the ONLY
   * thing that lets the QS account fields out: a merchant's page is built
   * without them, so they cannot leak through the shared cache either.
   */
  async skus(
    input: StockReportFilterInput,
    args: StockSkuQueryArgs,
    staff = false,
  ): Promise<StockSkuPageModel> {
    const scope = this.scopeOf(input);
    const sig = this.sig('sk', scope, {
      p: args.page,
      z: args.pageSize,
      sf: args.sortField,
      sd: args.sortDir,
      st: staff,
    });
    const ver = await this.cache.version(StockReportService.NS);
    return this.cache.getOrLoad(
      `stk:sk:v${ver}:${sig}`,
      StockReportService.TTL,
      () => this.buildSkus(scope, args, staff),
    );
  }

  private async buildSkus(
    scope: StockScope,
    args: StockSkuQueryArgs,
    staff: boolean,
  ): Promise<StockSkuPageModel> {
    const [tiles] = await this.db.$queryRaw<
      {
        total_all: bigint;
        out_of_stock: bigint;
        low_stock: bigint;
        total_stock: bigint;
      }[]
    >(Prisma.sql`
      SELECT COUNT(*) AS total_all,
             COALESCE(SUM(s.stock), 0) AS total_stock,
             COALESCE(SUM(s.stock = 0), 0) AS out_of_stock,
             COALESCE(SUM(s.stock BETWEEN 1 AND 20), 0) AS low_stock
        FROM product_skus s
       WHERE ${skuScopeWhere(scope, { withLevel: false, merchantBroaden: 'viaMyProducts' })}
    `);

    const [cnt] = await this.db.$queryRaw<{ n: bigint }[]>(Prisma.sql`
      SELECT COUNT(*) AS n
        FROM product_skus s
       WHERE ${skuScopeWhere(scope, { withLevel: true, merchantBroaden: 'viaMyProducts' })}
    `);
    const total = int(cnt?.n);

    const offset = (args.page - 1) * args.pageSize;
    const rows =
      total === 0
        ? []
        : await this.db.$queryRaw<SkuSqlRow[]>(Prisma.sql`
      SELECT
        s.id AS id, ${SKU_CODE_EXPR} AS code, s.variety_json AS variety_json,
        s.product_id AS product_id, p.title_en AS product_title,
        p.thumbnail AS product_thumbnail,
        p.slug AS product_slug, p.status AS product_status,
        p.availability AS product_availability,
        c.code AS country_code,
        (${OWNERSHIP_EXPR}) AS ownership,
        usr.username AS owner_name,
        s.stock AS stock, s.virtual_stock AS virtual_stock, s.stock_band AS stock_band,
        ${
          staff
            ? Prisma.sql`sl.id AS sku_list_id, qa.id AS account_id,
        CASE WHEN qa.id IS NULL THEN NULL
             ELSE COALESCE(NULLIF(TRIM(qa.label), ''), CONCAT(qa.country_code, ' account #', qa.id)) END AS account_label`
            : Prisma.sql`NULL AS sku_list_id, NULL AS account_id, NULL AS account_label`
        }
      FROM product_skus s
      JOIN products p ON p.id = s.product_id
      JOIN countries c ON c.id = s.country_id
      LEFT JOIN users usr ON usr.id = COALESCE(s.merchant_id, s.owner_seller_id)
      ${
        staff
          ? Prisma.sql`LEFT JOIN sku_list sl ON sl.id = s.sku_list_id
      LEFT JOIN qs_accounts qa ON qa.id = sl.account_id`
          : Prisma.empty
      }
      WHERE ${skuScopeWhere(scope, { withLevel: true, merchantBroaden: 'viaMyProducts' })}
      ORDER BY ${skuOrderBy(args.sortField, args.sortDir)}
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
        // Same rule as the /products "View" action.
        productStorefront:
          r.product_status !== 'accepted_admin'
            ? undefined
            : Number(r.product_availability)
              ? 'public'
              : 'private',
        ownership:
          r.ownership === 'MARKETPLACE'
            ? StockOwnership.MARKETPLACE
            : StockOwnership.MERCHANT,
        ownerName:
          r.ownership === 'MARKETPLACE'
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

  // ── SKU type-ahead (filter popup) ────────────────────────────────────────

  /**
   * Up to 20 SKUs matching `q` on code or product title. `merchantId` is the
   * `reports.viewOwn` scope forced by the resolver — a merchant only ever sees
   * their own SKUs in the picker. Not cached: a keystroke stream, tiny result.
   */
  async searchSkus(
    q: string,
    merchantId?: string,
    agencyIds?: bigint[],
  ): Promise<
    { id: string; code: string; productTitle: string; variety?: string }[]
  > {
    const term = `%${q.trim().replace(/[%_]/g, (m) => `\\${m}`)}%`;
    const ownIds = agencyIds ?? (merchantId != null ? [BigInt(merchantId)] : null);
    const scopeSql = ownIds
      ? Prisma.sql`AND (s.merchant_id IN (${Prisma.join(ownIds)}) OR s.owner_seller_id IN (${Prisma.join(ownIds)}))`
      : Prisma.empty;
    const rows = await this.db.$queryRaw<
      {
        id: bigint;
        code: string;
        product_title: string;
        variety_json: string | null;
      }[]
    >(Prisma.sql`
      SELECT s.sku_list_id AS id, ${SKU_CODE_EXPR} AS code, p.title_en AS product_title,
             s.variety_json AS variety_json
        FROM product_skus s
        JOIN products p ON p.id = s.product_id
       WHERE s.deleted_at IS NULL
         AND s.sku_list_id IS NOT NULL
         AND (${SKU_CODE_EXPR} LIKE ${term} OR p.title_en LIKE ${term})
         ${scopeSql}
       ORDER BY (${SKU_CODE_EXPR} = ${q.trim()}) DESC, ${SKU_CODE_EXPR} ASC, s.id ASC
       LIMIT 200
    `);
    // 073: ONE physical SKU (sku_list) is shared by every owner row (drop-
    // shipping + each merchant's wholesale), so the picker lists it once and the
    // filter matches `product_skus.sku_list_id` — never one entry per owner.
    const seen = new Set<string>();
    const out: {
      id: string;
      code: string;
      productTitle: string;
      variety?: string;
    }[] = [];
    for (const r of rows) {
      const id = r.id.toString();
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        code: r.code,
        productTitle: r.product_title,
        variety: varietyLabel(r.variety_json),
      });
      if (out.length === 20) break;
    }
    return out;
  }

  // ── product type-ahead (filter popup) ────────────────────────────────────

  /**
   * Up to 20 products matching `q` on either-language title. `merchantId` is the
   * `reports.viewOwn` scope forced by the resolver: a merchant is offered only
   * products he can actually work with — one he owns a SKU on, OR one carried on
   * our pooled marketplace (drop-shipping) stock. Staff (`merchantId` undefined)
   * see every product. Not cached: a keystroke stream, tiny result.
   */
  async searchProducts(
    q: string,
    merchantId?: string,
    agencyIds?: bigint[],
  ): Promise<{ id: string; title: string }[]> {
    const term = `%${q.trim().replace(/[%_]/g, (m) => `\\${m}`)}%`;
    const ownIds = agencyIds ?? (merchantId != null ? [BigInt(merchantId)] : null);
    const scopeSql = ownIds
      ? Prisma.sql`AND EXISTS (
             SELECT 1 FROM product_skus s
              WHERE s.product_id = p.id
                AND s.deleted_at IS NULL
                AND (
                  s.merchant_id IN (${Prisma.join(ownIds)})
                  OR s.owner_seller_id IN (${Prisma.join(ownIds)})
                  OR (s.owner_key = 0 AND s.sale_type = 'dropshipping')
                ))`
      : Prisma.empty;
    const rows = await this.db.$queryRaw<
      { id: number | bigint; title: string }[]
    >(Prisma.sql`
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

  // ── helpers ──────────────────────────────────────────────────────────────

  private scopeOf(input: StockReportFilterInput): StockScope {
    const scope = toScope(input);
    if (!(scope.from < scope.to)) {
      scope.to = new Date(scope.from.getTime() + 86_400_000);
    }
    return scope;
  }

  private sig(
    kind: string,
    scope: StockScope,
    page: Record<string, unknown>,
  ): string {
    return createHash('sha1')
      .update(
        JSON.stringify({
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
          ho: scope.hasOrders ?? null,
          ...page,
        }),
      )
      .digest('hex');
  }
}

// ── pure mappers ───────────────────────────────────────────────────────────

function toMoveStatus(v: string): StockMoveStatus {
  switch (v) {
    case 'WFD':
      return StockMoveStatus.WFD;
    case 'RETURNED':
      return StockMoveStatus.RETURNED;
    case 'PENDING':
      return StockMoveStatus.PENDING;
    case 'ARCHIVED':
      return StockMoveStatus.ARCHIVED;
    case 'PURCHASE':
      return StockMoveStatus.PURCHASE;
    case 'DECLINED_PURCHASE':
      return StockMoveStatus.DECLINED_PURCHASE;
    default:
      return StockMoveStatus.MANUAL;
  }
}

function toBand(v: string): StockBandGql {
  switch (v) {
    case 'out':
      return StockBandGql.OUT;
    case 'critical':
      return StockBandGql.CRITICAL;
    case 'low':
      return StockBandGql.LOW;
    default:
      return StockBandGql.OK;
  }
}

/** Only primitives become text — an object never stringifies to "[object Object]". */
function prim(v: unknown): string {
  return typeof v === 'string'
    ? v
    : typeof v === 'number' || typeof v === 'boolean'
      ? String(v)
      : '';
}

/**
 * `variety_json` is a resolved `[{label:{en,ar},value}]`-ish blob. Compact it to
 * one human string ("Black · M") for the table cell; a malformed row → no label.
 */
function varietyLabel(json: string | null): string | undefined {
  if (!json) return undefined;
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return undefined;
    const parts = parsed
      .map((v): string => {
        if (v && typeof v === 'object') {
          const rec = v as Record<string, unknown>;
          const label = rec.label;
          if (typeof label === 'string') return label;
          if (label && typeof label === 'object') {
            const l = label as Record<string, unknown>;
            return prim(l.en) || prim(l.ar) || prim(Object.values(l)[0]);
          }
          return prim(rec.value) || prim(rec.v);
        }
        return prim(v);
      })
      .filter(Boolean);
    return parts.length ? parts.join(' · ') : undefined;
  } catch {
    return undefined;
  }
}
