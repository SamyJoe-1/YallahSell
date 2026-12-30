import type { AgencyScopeArg } from '../scope/merchant-scope';
import {
  Field,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

/**
 * Stock Management (Reports section) — two table views over ONE shared filter.
 *
 *   stockMovements  the per-SKU inc/dec ledger, newest first. Order-driven
 *                   moves (`order_stock_moves`) MERGED with manual admin
 *                   corrections (`activity_log` `sku.stock_changed`) — every
 *                   unit that ever moved through a SKU, not an orders view.
 *   stockSkus       the SKU roster with its live count and alert band.
 *
 * Both are server-paginated and server-sorted (the movement ledger is
 * unbounded); export takes the whole filtered set through the job engine.
 *
 * Owns no tables. Read-only SQL over `product_skus` / `order_stock_moves` /
 * `activity_log`, behind the `reports` cache namespace (already bumped by every
 * order write; `adjustStock` bumps it too) and the `reports.view` /
 * `reports.viewOwn` grants.
 */

// ── enums ──────────────────────────────────────────────────────────────────

/** Whose stock this SKU is: our marketplace pool, or a merchant's own units. */
export enum StockOwnership {
  MARKETPLACE = 'MARKETPLACE',
  MERCHANT = 'MERCHANT',
}
registerEnumType(StockOwnership, { name: 'StockOwnership' });

/** Direction of a single movement — the sign of `qty`. */
export enum StockChangeKind {
  INC = 'INC',
  DEC = 'DEC',
}
registerEnumType(StockChangeKind, { name: 'StockChangeKind' });

/**
 * The order status AT THE MOMENT the stock moved, derived from the move reason
 * (each reason is exactly one transition in the stock state machine):
 *   confirm → WFD   return → RETURNED   reset → PENDING   archive → ARCHIVED
 * `MANUAL` = an admin stock correction, which has no order.
 */
export enum StockMoveStatus {
  WFD = 'WFD',
  RETURNED = 'RETURNED',
  PENDING = 'PENDING',
  ARCHIVED = 'ARCHIVED',
  MANUAL = 'MANUAL',
  PURCHASE = 'PURCHASE',
  DECLINED_PURCHASE = 'DECLINED_PURCHASE',
}
registerEnumType(StockMoveStatus, { name: 'StockMoveStatus' });

/** The stored alert band, derived from `stock` (026): out 0, critical 1–15, low 16–30, ok >30. */
export enum StockBandGql {
  OUT = 'OUT',
  CRITICAL = 'CRITICAL',
  LOW = 'LOW',
  OK = 'OK',
}
registerEnumType(StockBandGql, { name: 'StockBandGql' });

/** Stock-level filter buckets, shared by both tables. */
export enum StockLevelFilter {
  ALL = 'ALL',
  OUT = 'OUT',
  /** In stock: more than 0. */
  GT0 = 'GT0',
  LT15 = 'LT15',
  LT30 = 'LT30',
  LT50 = 'LT50',
  GT100 = 'GT100',
}
registerEnumType(StockLevelFilter, { name: 'StockLevelFilter' });

/** SKU sale type filter: drop-shipping vs services (wholesale). Omitted = both. */
export enum StockSaleTypeFilter {
  DROPSHIPPING = 'DROPSHIPPING',
  SERVICES = 'SERVICES',
}
registerEnumType(StockSaleTypeFilter, { name: 'StockSaleTypeFilter' });

export enum StockMoveSortField {
  AT = 'AT',
  SKU = 'SKU',
  PRODUCT = 'PRODUCT',
  OWNERSHIP = 'OWNERSHIP',
  STATUS = 'STATUS',
  QTY = 'QTY',
  STOCK_AFTER = 'STOCK_AFTER',
}
registerEnumType(StockMoveSortField, { name: 'StockMoveSortField' });

export enum StockSkuSortField {
  SKU = 'SKU',
  PRODUCT = 'PRODUCT',
  OWNERSHIP = 'OWNERSHIP',
  STOCK = 'STOCK',
  BAND = 'BAND',
  COUNTRY = 'COUNTRY',
  CREATED = 'CREATED',
}
registerEnumType(StockSkuSortField, { name: 'StockSkuSortField' });

export enum StockSortDir {
  ASC = 'ASC',
  DESC = 'DESC',
}
registerEnumType(StockSortDir, { name: 'StockSortDir' });

export enum StockExportTable {
  MOVEMENTS = 'MOVEMENTS',
  SKUS = 'SKUS',
  /** Both tables, one document — the single consolidated export button. */
  BOTH = 'BOTH',
}
registerEnumType(StockExportTable, { name: 'StockExportTable' });

export enum StockExportFormat {
  XLSX = 'XLSX',
  PDF = 'PDF',
}
registerEnumType(StockExportFormat, { name: 'StockExportFormat' });

// ── shared filter ──────────────────────────────────────────────────────────

@InputType()
export class StockReportFilterInput {
  /** Server-set by the resolver (127). NOT a GraphQL field — clients cannot send it. */
  @IsOptional()
  @IsObject()
  agencyScope?: AgencyScopeArg;

  /** Inclusive lower bound on the MOVEMENT date. Bare `YYYY-MM-DD` or full ISO. */
  @Field()
  @Matches(/^\d{4}-\d{2}-\d{2}([T ].*)?$/, { message: 'from must be a date' })
  from!: string;

  /** Exclusive upper bound (a bare date is treated as end-of-day). */
  @Field()
  @Matches(/^\d{4}-\d{2}-\d{2}([T ].*)?$/, { message: 'to must be a date' })
  to!: string;

  /** SKU destination countries. Empty / omitted = all. */
  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  countryIds?: number[];

  /** Owning merchant (matches `merchant_id` OR `owner_seller_id`). */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  merchantId?: string;

  /**
   * STAFF filter (agency): only this agency's numbers = its merchants + itself.
   * Resolved server-side to a merchant set; ignored for non-staff callers.
   */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{1,18}$/)
  agencyId?: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  productId?: string;

  /** Restrict to these SKU ids. */
  @Field(() => [ID], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  skuIds?: string[];

  /** Restrict to SKUs that appear on these order ids (order_items). */
  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  orderIds?: number[];

  /** Drop-shipping or Services (wholesale) SKUs only. Omitted = both. */
  @Field(() => StockSaleTypeFilter, { nullable: true })
  @IsOptional()
  @IsIn(Object.values(StockSaleTypeFilter))
  saleType?: StockSaleTypeFilter;

  /** All-time order history: true = on at least one order, false = never ordered. Omitted = all. */
  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  hasOrders?: boolean;

  @Field(() => StockLevelFilter, { defaultValue: StockLevelFilter.ALL })
  @IsIn(Object.values(StockLevelFilter))
  stockLevel: StockLevelFilter = StockLevelFilter.ALL;
}

// ── movement ledger ────────────────────────────────────────────────────────

@ObjectType()
export class StockMovementRowModel {
  /** Stable synthetic id (`mv-<id>` / `adj-<id>`). */
  @Field(() => ID) id!: string;
  /**
   * ISO-8601 UTC instant, as a STRING — not a `Date`. This payload is cached in
   * Redis (doctrine §5.1): `JSON.stringify` turns a `Date` into a string on the
   * way in, so on every cache HIT the value is already a string and the
   * `DateTime` scalar's `serialize()` rejects it ("returned: null"). It worked
   * only on the cache-miss request. Every other figure in the reporting module
   * is a pre-formatted string/number for exactly this reason; `at` now matches.
   * The frontend already types it `string` and only does string ops on it.
   */
  @Field() at!: string;

  @Field(() => ID) skuId!: string;
  @Field() skuCode!: string;
  @Field({ nullable: true }) variety?: string;
  @Field() countryCode!: string;

  @Field(() => ID) productId!: string;
  @Field() productTitle!: string;

  @Field(() => StockOwnership) ownership!: StockOwnership;
  /** Merchant username when `ownership = MERCHANT`, else null. */
  @Field({ nullable: true }) ownerName?: string;

  @Field(() => ID, { nullable: true }) orderId?: string;
  /** The person who made the move ("System" when automatic). Null for merchants. */
  @Field({ nullable: true }) byName?: string;
  @Field(() => StockMoveStatus) statusAtMove!: StockMoveStatus;
  /** 145: `YS-12` on a purchase move. Staff only, never sent to a merchant or agency. */
  @Field({ nullable: true }) purchaseRef?: string;

  @Field(() => StockChangeKind) changeKind!: StockChangeKind;
  /** SIGNED: negative = units left the shelf, positive = returned. */
  @Field(() => Int) qty!: number;
  /** The SKU's stock immediately AFTER this move (walked back from live stock). */
  @Field(() => Int) stockAfter!: number;
}

@ObjectType()
export class StockMovementPageModel {
  @Field(() => [StockMovementRowModel]) rows!: StockMovementRowModel[];
  @Field(() => Int) total!: number;
  @Field(() => Int) page!: number;
  @Field(() => Int) pageSize!: number;
  /**
   * True when the filtered SKU set was capped (too wide a filter). The rows are
   * still correct for the SKUs that made the cut — the UI shows a "narrow your
   * filters" hint.
   */
  @Field() capped!: boolean;

  // headline tiles — over the WHOLE filtered window, not just this page
  @Field(() => Int) unitsIn!: number;
  @Field(() => Int) unitsOut!: number;
}

// ── SKU roster ─────────────────────────────────────────────────────────────

@ObjectType()
export class StockSkuRowModel {
  @Field(() => ID) skuId!: string;
  @Field() skuCode!: string;
  @Field({ nullable: true }) variety?: string;
  @Field() countryCode!: string;

  @Field(() => ID) productId!: string;
  @Field() productTitle!: string;
  @Field({ nullable: true }) productThumbnail?: string;
  @Field({ nullable: true }) productSlug?: string;
  /** 'public' | 'private' | null — which storefront page the title opens. */
  @Field({ nullable: true }) productStorefront?: string;

  @Field(() => StockOwnership) ownership!: StockOwnership;
  @Field({ nullable: true }) ownerName?: string;

  @Field(() => Int) stock!: number;
  @Field(() => Int) virtualStock!: number;
  @Field(() => StockBandGql) band!: StockBandGql;

  /** 097 — QS account the physical SKU lives on. STAFF ONLY: always null for a merchant. */
  @Field(() => Int, { nullable: true }) accountId?: number;
  /** The account's label (what a person reads), never the id. STAFF ONLY. */
  @Field({ nullable: true }) accountLabel?: string;
  /** The physical SKU (sku_list id) — what the Account cell edits. STAFF ONLY. */
  @Field(() => ID, { nullable: true }) skuListId?: string;
}

@ObjectType()
export class StockSkuOptionModel {
  @Field(() => ID) id!: string;
  @Field() code!: string;
  @Field() productTitle!: string;
  @Field({ nullable: true }) variety?: string;
}

@ObjectType()
export class StockProductOptionModel {
  @Field(() => ID) id!: string;
  @Field() title!: string;
}

@ObjectType()
export class StockSkuPageModel {
  @Field(() => [StockSkuRowModel]) rows!: StockSkuRowModel[];
  @Field(() => Int) total!: number;
  @Field(() => Int) page!: number;
  @Field(() => Int) pageSize!: number;

  // headline tiles — over the filtered set, ignoring the stock-level bucket
  @Field(() => Int) totalSkus!: number;
  @Field(() => Int) outOfStock!: number;
  /** stock 1–20. */
  @Field(() => Int) lowStock!: number;
  /** Σ stock over the filtered set (type filter applied, stock-level bucket ignored). */
  @Field(() => Int) totalStock!: number;
}

// ── pagination / sort args (plain, not an input class, kept resolver-side) ──

export const STOCK_PAGE_MAX = 200;
export const STOCK_PAGE_DEFAULT = 25;

@InputType()
export class StockMovementQueryArgs {
  @Field(() => Int, { defaultValue: 1 })
  @IsInt()
  @Min(1)
  page = 1;

  @Field(() => Int, { defaultValue: STOCK_PAGE_DEFAULT })
  @IsInt()
  @Min(1)
  @Max(STOCK_PAGE_MAX)
  pageSize = STOCK_PAGE_DEFAULT;

  @Field(() => StockMoveSortField, { defaultValue: StockMoveSortField.AT })
  @IsIn(Object.values(StockMoveSortField))
  sortField: StockMoveSortField = StockMoveSortField.AT;

  @Field(() => StockSortDir, { defaultValue: StockSortDir.DESC })
  @IsIn(Object.values(StockSortDir))
  sortDir: StockSortDir = StockSortDir.DESC;
}

@InputType()
export class StockSkuQueryArgs {
  @Field(() => Int, { defaultValue: 1 })
  @IsInt()
  @Min(1)
  page = 1;

  @Field(() => Int, { defaultValue: STOCK_PAGE_DEFAULT })
  @IsInt()
  @Min(1)
  @Max(STOCK_PAGE_MAX)
  pageSize = STOCK_PAGE_DEFAULT;

  @Field(() => StockSkuSortField, { defaultValue: StockSkuSortField.CREATED })
  @IsIn(Object.values(StockSkuSortField))
  sortField: StockSkuSortField = StockSkuSortField.CREATED;

  @Field(() => StockSortDir, { defaultValue: StockSortDir.DESC })
  @IsIn(Object.values(StockSortDir))
  sortDir: StockSortDir = StockSortDir.DESC;
}
