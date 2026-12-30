import { gql } from "../graphql";
import type { ExportJob } from "./exports";

/**
 * Stock Management (Reports section) — two server-paginated table views over
 * ONE shared filter.
 *
 *   fetchStockMovements  per-SKU inc/dec ledger, newest first (order-driven
 *                        moves merged with manual admin corrections).
 *   fetchStockSkus       the SKU roster with live stock + alert band.
 *
 * Sorting and pagination travel to the server (the movement ledger is
 * unbounded). Export takes the whole filtered set: xlsx client-side (loop the
 * query), PDF via the backend job.
 */

export type StockOwnership = "MARKETPLACE" | "MERCHANT";
export type StockChangeKind = "INC" | "DEC";
export type StockMoveStatus =
  | "WFD"
  | "RETURNED"
  | "PENDING"
  | "ARCHIVED"
  | "MANUAL"
  | "PURCHASE"
  | "DECLINED_PURCHASE";
export type StockBand = "OUT" | "CRITICAL" | "LOW" | "OK";
export type StockLevelFilter = "ALL" | "OUT" | "GT0" | "LT15" | "LT30" | "LT50" | "GT100";
export type StockSaleTypeFilter = "DROPSHIPPING" | "SERVICES";
export type StockSortDir = "ASC" | "DESC";
export type StockMoveSortField =
  | "AT"
  | "SKU"
  | "PRODUCT"
  | "OWNERSHIP"
  | "STATUS"
  | "QTY"
  | "STOCK_AFTER";
export type StockSkuSortField =
  | "SKU"
  | "PRODUCT"
  | "OWNERSHIP"
  | "CREATED"
  | "STOCK"
  | "BAND"
  | "COUNTRY";
export type StockExportTable = "MOVEMENTS" | "SKUS" | "BOTH";
export type StockExportFormat = "XLSX" | "PDF";

export interface StockReportFilterInput {
  from: string;
  to: string;
  countryIds?: number[];
  merchantId?: string;
  /** STAFF only: that agency's numbers (its merchants + itself). */
  agencyId?: string;
  productId?: string;
  skuIds?: string[];
  orderIds?: number[];
  /** Omitted = both types. */
  saleType?: StockSaleTypeFilter;
  /** All-time order history. Undefined = all SKUs. */
  hasOrders?: boolean;
  stockLevel: StockLevelFilter;
}

export interface StockMovementRow {
  id: string;
  at: string;
  skuId: string;
  skuCode: string;
  variety: string | null;
  countryCode: string;
  productId: string;
  productTitle: string;
  ownership: StockOwnership;
  ownerName: string | null;
  orderId: string | null;
  /** Who made the move; "System" when automatic; null for merchants. */
  byName: string | null;
  statusAtMove: StockMoveStatus;
  /** `YS-12` on a purchase move (145). Staff only; null for merchants. */
  purchaseRef: string | null;
  changeKind: StockChangeKind;
  qty: number;
  stockAfter: number;
}

export interface StockMovementPage {
  rows: StockMovementRow[];
  total: number;
  page: number;
  pageSize: number;
  capped: boolean;
  unitsIn: number;
  unitsOut: number;
}

export interface StockSkuRow {
  skuId: string;
  skuCode: string;
  variety: string | null;
  countryCode: string;
  productId: string;
  productTitle: string;
  productThumbnail: string | null;
  productSlug: string | null;
  productStorefront: "public" | "private" | null;
  ownership: StockOwnership;
  ownerName: string | null;
  stock: number;
  virtualStock: number;
  band: StockBand;
  /** Staff only — always null on the merchant dashboard (the server never sends it). */
  skuListId: string | null;
  accountId: number | null;
  accountLabel: string | null;
}

export interface StockSkuPage {
  rows: StockSkuRow[];
  total: number;
  page: number;
  pageSize: number;
  totalSkus: number;
  outOfStock: number;
  lowStock: number;
  totalStock: number;
}

export interface StockSkuOption {
  id: string;
  code: string;
  productTitle: string;
  variety: string | null;
}

export interface StockProductOption {
  id: string;
  title: string;
}

const MOVEMENT_FIELDS = `
  rows {
    id at skuId skuCode variety countryCode
    productId productTitle
    ownership ownerName
    orderId byName statusAtMove purchaseRef
    changeKind qty stockAfter
  }
  total page pageSize capped unitsIn unitsOut`;

const SKU_FIELDS = `
  rows {
    skuId skuCode variety countryCode
    productId productTitle productThumbnail productSlug productStorefront
    ownership ownerName
    stock virtualStock band
    skuListId accountId accountLabel
  }
  total page pageSize totalSkus outOfStock lowStock totalStock`;

export interface StockMovementQuery {
  page: number;
  pageSize: number;
  sortField: StockMoveSortField;
  sortDir: StockSortDir;
}

export interface StockSkuQuery {
  page: number;
  pageSize: number;
  sortField: StockSkuSortField;
  sortDir: StockSortDir;
}

export async function fetchStockMovements(
  filter: StockReportFilterInput,
  query: StockMovementQuery,
): Promise<StockMovementPage> {
  const res = await gql<{ stockMovements: StockMovementPage }>(
    `query StockMovements($filter: StockReportFilterInput!, $query: StockMovementQueryArgs) {
       stockMovements(filter: $filter, query: $query) { ${MOVEMENT_FIELDS} }
     }`,
    { filter, query },
    { auth: true },
  );
  return res.stockMovements;
}

export async function fetchStockSkus(
  filter: StockReportFilterInput,
  query: StockSkuQuery,
): Promise<StockSkuPage> {
  const res = await gql<{ stockSkus: StockSkuPage }>(
    `query StockSkus($filter: StockReportFilterInput!, $query: StockSkuQueryArgs) {
       stockSkus(filter: $filter, query: $query) { ${SKU_FIELDS} }
     }`,
    { filter, query },
    { auth: true },
  );
  return res.stockSkus;
}

export async function searchStockSkus(q: string): Promise<StockSkuOption[]> {
  if (!q || q.trim().length < 2) return [];
  const res = await gql<{ stockSkuSearch: StockSkuOption[] }>(
    `query StockSkuSearch($q: String!) {
       stockSkuSearch(q: $q) { id code productTitle variety }
     }`,
    { q },
    { auth: true },
  );
  return res.stockSkuSearch;
}

/**
 * Product type-ahead for the filter. Server-scoped: a merchant is offered only
 * products he owns a SKU on or that ride the pooled marketplace stock; staff
 * (`reports.view`) get every product.
 */
export async function searchStockProducts(
  q: string,
): Promise<StockProductOption[]> {
  if (!q || q.trim().length < 2) return [];
  const res = await gql<{ stockProductSearch: StockProductOption[] }>(
    `query StockProductSearch($q: String!) {
       stockProductSearch(q: $q) { id title }
     }`,
    { q },
    { auth: true },
  );
  return res.stockProductSearch;
}

// ── export ────────────────────────────────────────────────────────────────

const EXPORT_FIELDS = `id status percent rowsDone rowsTotal filename downloadUrl error windowLabel`;

export async function startStockExport(
  filter: StockReportFilterInput,
  table: StockExportTable,
  format: StockExportFormat,
): Promise<ExportJob> {
  const res = await gql<{ stockReportStartExport: ExportJob }>(
    `mutation StockStartExport($filter: StockReportFilterInput!, $table: StockExportTable!, $format: StockExportFormat!) {
       stockReportStartExport(filter: $filter, table: $table, format: $format) { ${EXPORT_FIELDS} }
     }`,
    { filter, table, format },
    { auth: true },
  );
  return res.stockReportStartExport;
}

export async function pollStockExportJob(id: string): Promise<ExportJob> {
  const res = await gql<{ stockReportExportJob: ExportJob }>(
    `query StockExportJob($id: ID!) { stockReportExportJob(id: $id) { ${EXPORT_FIELDS} } }`,
    { id },
    { auth: true },
  );
  return res.stockReportExportJob;
}
