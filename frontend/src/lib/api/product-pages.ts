import { gql } from "../graphql";

/**
 * The dedicated product pages' data layer.
 *
 * `lib/api/products.ts` next door is the CREATE WIZARD's: one read, one write,
 * whole tree, because a product that does not exist yet cannot be built in
 * pieces. This file is the opposite problem — a product that already exists,
 * edited one page at a time by people who each hold a different grant.
 *
 * The rule that shapes every call here: A PAGE SENDS ONLY WHAT IT SHOWS. The
 * information page has no market in its payload, the markets page has no stock
 * in its payload, and the stock page sends one SKU at a time. Anything wider is
 * a page that silently overwrites a tab the user never opened — and no
 * optimistic-lock token catches that, because the client really did read the
 * row it is now clobbering.
 *
 * MONEY IS A STRING throughout, same as the wizard: `<input type="number">`
 * yields a double, and a double written into DECIMAL(12,2) is how 12.10 becomes
 * 12.099999999.
 */

// ── The shared header ────────────────────────────────────────────────────────

export interface ProductHeader {
  id: number;
  titleEn: string;
  titleAr: string;
  slug: string;
  thumbnail?: string;
  categoryName?: string;
  status: string;
  statusLabel: string;
  availability: boolean;
  isDropshipping: boolean;
  isWholesale: boolean;
  marketCount: number;
  skuCount: number;
  totalStock: number;
  fromPrice?: string;
  currencyCode?: string;
  currencySymbol?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Loaded ONCE by the product layout and handed to every tab. Four tabs each
 * asking for the product's title is four queries to paint one heading that does
 * not change while you are on the product.
 */
export async function fetchProductHeader(productId: number): Promise<ProductHeader> {
  const res = await gql<{ adminProductHeader: ProductHeader }>(
    `query ProductHeader($productId: Int!) {
       adminProductHeader(productId: $productId) {
         id titleEn titleAr slug thumbnail categoryName
         status statusLabel availability isDropshipping isWholesale
         marketCount skuCount totalStock fromPrice currencyCode currencySymbol
         createdAt updatedAt
       }
     }`,
    { productId },
    { auth: true },
  );
  return res.adminProductHeader;
}

// ── Page 1: information ──────────────────────────────────────────────────────

/**
 * EXACTLY what the information page sends.
 *
 * No price, no market, no stock, no `status` — and not by omission at the call
 * site but because the type cannot express them. The server input is the same
 * shape for the same reason.
 */
export interface SaveProductContentInput {
  id: number;
  updatedAt?: string;
  titleAr: string;
  titleEn: string;
  titleRu: string;
  slug?: string;
  descriptionAr?: string;
  descriptionEn?: string;
  descriptionRu?: string;
  categoryId?: number;
  /** `products.badge` — one of the curated list, or omitted for "no badge".
   *  Sent verbatim so an untouched value round-trips instead of being cleared. */
  badge?: string;
  /** Sale type (012). Always sent — an omitted flag defaults to the column
   *  default server-side, which would silently retype the product. */
  isDropshipping: boolean;
  isWholesale: boolean;
  /** Whole-product default for the price gate (017). Always sent — same
   *  reasoning as isDropshipping/isWholesale above. */
  showPrice: boolean;
  /** Whole-product stock visibility gate. Always sent — same reasoning. */
  showRequest: boolean;
  thumbnail?: string;
  images: string[];
  video?: string;
  keywords?: string;
  /** Traders assigned to this product (join table) — new SKUs only carry the prefix. */
  traderIds?: number[];
}

export async function saveProductContent(input: SaveProductContentInput): Promise<number> {
  const res = await gql<{ adminSaveProductContent: number }>(
    `mutation SaveProductContent($input: ProductContentInput!) {
       adminSaveProductContent(input: $input)
     }`,
    { input },
    { auth: true },
  );
  return res.adminSaveProductContent;
}

// ── Page 2: markets, variants, SKUs ──────────────────────────────────────────

/**
 * A SKU as the markets page sends it.
 *
 * `stock` is sent ONLY when the signed-in user holds `products.stock` — the
 * field is a disabled `0` for everyone else, and the server (`saveMarkets`)
 * discards it for anyone without that grant regardless of what arrives. Omitted
 * means "leave the warehouse alone": an existing row keeps its count, a new row
 * starts at zero.
 */
export interface MarketSkuInput {
  id?: string;
  code?: string;
  varietyKey: string;
  traderPrice?: string;
  shippingLaneId?: number;
  active: boolean;
  /** Which table the row came from. Always sent — see ProductMarketSkuInput. */
  saleType: "dropshipping" | "wholesale";
  /** Required on a wholesale row, absent on a drop-shipping one. */
  merchantId?: string;
  /** Real units. Present only for a `products.stock` holder — see above. */
  stock?: number;
  /** Which of the product's assigned traders this row belongs to. Drop-shipping only. */
  traderId?: number;
  /** Perishable products: expiry (ISO) of the units this save adds to the row. */
  expiresAt?: string;
}

export interface MarketOfferInput {
  id?: number;
  countryId: number;
  shipsFromCountryId: number;
  defaultTraderPrice?: string;
  compareAtPrice?: string;
  deliveryFeeOverride?: string;
  callcenterFeeOverride?: string;
  markupMinBp?: number;
  markupMaxBp?: number;
  active: boolean;
  sortOrder: number;
  skus: MarketSkuInput[];
}

export interface SaveProductMarketsInput {
  id: number;
  updatedAt?: string;
  /** The option definition. Travels with the offers — see the server input. */
  varieties?: string;
  /**
   * Sale type (012) — set from THIS page now, since the toggle that gates the
   * Drop-shipping/Wholesale cards lives here. Always sent — an omitted flag
   * defaults to the column default server-side, which would silently retype
   * the product.
   */
  isDropshipping: boolean;
  isWholesale: boolean;
  /**
   * "Show price on marketplace" (017) — moved here from the information page so
   * it sits with Sale type. Always sent; an omitted flag would fall to the
   * column default and silently un-hide a product's price.
   */
  showPrice: boolean;
  /** "Show stock on marketplace" — same gate, always sent. */
  showRequest: boolean;
  offers: MarketOfferInput[];
}

/**
 * Prices in this payload are DISCARDED server-side for a caller without
 * `products.pricing` — replaced with what the database already holds, not
 * nulled. That is why the page may safely echo back the values it was shown
 * even when the money fields are read-only for this user.
 */
export async function saveProductMarkets(input: SaveProductMarketsInput): Promise<number> {
  const res = await gql<{ adminSaveProductMarkets: number }>(
    `mutation SaveProductMarkets($input: ProductMarketsInput!) {
       adminSaveProductMarkets(input: $input)
     }`,
    { input },
    { auth: true },
  );
  return res.adminSaveProductMarkets;
}

// ── Page 3: stock ────────────────────────────────────────────────────────────

export interface StockSku {
  id: string;
  code: string;
  varietyKey: string;
  varietyJson?: string;
  countryId: number;
  countryCode: string;
  /** Real physical units — admin truth, and what orders decrement. */
  stock: number;
  /** What the storefront shows. Equal to `stock` unless held back on purpose. */
  virtualStock: number;
  active: boolean;
  /** Non-null = a seller's private share. Read-only to admins. */
  ownerSellerId?: string;
  /** `dropshipping` | `wholesale` (012). The Stock page splits its table on it. */
  saleType: "dropshipping" | "wholesale";
  merchantId?: string;
  /** Resolved server-side; the browser never joins users to SKUs itself. */
  merchantName?: string;
  updatedAt: string;
}

/**
 * One real movement in or out of a SKU.
 *
 * Merged server-side from `order_stock_moves` (a confirm deducts, a
 * return/reset/archive puts back) and the manual-correction rows in
 * `activity_log`. `balance` is walked back from the SKU's current stock, so the
 * newest row's balance is the live figure. `prototype` is always false now —
 * kept on the type for one release so the page's guard is a no-op.
 */
export interface StockMovement {
  id: string;
  /** Signed: positive is units IN, negative is units OUT. Never zero. */
  delta: number;
  /** The running total AFTER this movement. */
  balance: number;
  /** order | return | reset | archive | correction */
  kind: string;
  summary: string;
  actorLabel?: string;
  at: string;
  prototype: boolean;
  /** Which SKU this row belongs to — the product-wide Stock tab's own column. */
  skuId: string;
  skuCode: string;
  /** `dropshipping` | `wholesale` (012). */
  saleType: "dropshipping" | "wholesale";
  /** The order's owning merchant/marketer — blank for a manual correction. */
  merchantName?: string;
}

export interface SkuStockDetail {
  sku: StockSku;
  movements: StockMovement[];
  /** Older movements exist beyond the returned window — ask with a larger limit. */
  hasMore: boolean;
}

export interface ProductStockMovements {
  movements: StockMovement[];
  hasMore: boolean;
}

const STOCK_SKU_FIELDS = `
  id code varietyKey varietyJson countryId countryCode
  stock virtualStock active ownerSellerId updatedAt
  saleType merchantId merchantName
`;

export async function fetchProductStock(productId: number): Promise<StockSku[]> {
  const res = await gql<{ adminProductStock: StockSku[] }>(
    `query ProductStock($productId: Int!) {
       adminProductStock(productId: $productId) { ${STOCK_SKU_FIELDS} }
     }`,
    { productId },
    { auth: true },
  );
  return res.adminProductStock;
}

const STOCK_MOVEMENT_FIELDS = `
  id delta balance kind summary actorLabel at prototype
  skuId skuCode saleType merchantName
`;

export async function fetchSkuStock(
  productId: number,
  skuId: string,
  limit?: number,
): Promise<SkuStockDetail> {
  const res = await gql<{ adminSkuStock: SkuStockDetail }>(
    `query SkuStock($productId: Int!, $skuId: ID!, $limit: Int) {
       adminSkuStock(productId: $productId, skuId: $skuId, limit: $limit) {
         sku { ${STOCK_SKU_FIELDS} }
         movements { ${STOCK_MOVEMENT_FIELDS} }
         hasMore
       }
     }`,
    { productId, skuId, limit: limit ?? null },
    { auth: true },
  );
  return res.adminSkuStock;
}

/**
 * The outer Stock tab's ledger — the SAME merged movement source as
 * `fetchSkuStock`'s, across every SKU of the product instead of one.
 */
export async function fetchProductStockMovements(
  productId: number,
  limit?: number,
): Promise<ProductStockMovements> {
  const res = await gql<{ adminProductStockMovements: ProductStockMovements }>(
    `query ProductStockMovements($productId: Int!, $limit: Int) {
       adminProductStockMovements(productId: $productId, limit: $limit) {
         movements { ${STOCK_MOVEMENT_FIELDS} }
         hasMore
       }
     }`,
    { productId, limit: limit ?? null },
    { auth: true },
  );
  return res.adminProductStockMovements;
}

export interface AdjustStockInput {
  skuId: string;
  stock: number;
  virtualStock: number;
  /**
   * The `stock` value this page rendered. The server's UPDATE is conditional on
   * it, so an admin who opened the page at 40 units and types 45 while three
   * sold underneath them gets a conflict rather than silently resurrecting the
   * three units that just left the warehouse.
   */
  expectedStock: number;
  reason?: string;
  /** Perishable products: expiry (ISO) of the units this edit adds. */
  expiresAt?: string;
}

/** Returns the SKU as it now stands — the committed truth, not what was typed. */
export async function adjustSkuStock(
  productId: number,
  input: AdjustStockInput,
): Promise<StockSku> {
  const res = await gql<{ adminAdjustSkuStock: StockSku }>(
    `mutation AdjustSkuStock($productId: Int!, $input: SkuStockInput!) {
       adminAdjustSkuStock(productId: $productId, input: $input) { ${STOCK_SKU_FIELDS} }
     }`,
    { productId, input },
    { auth: true },
  );
  return res.adminAdjustSkuStock;
}

// ── Shared helpers ───────────────────────────────────────────────────────────

/**
 * `color:black|size:m` → "Black · M", from the labels the server resolved onto
 * the row at write time.
 *
 * Falls back to the raw key rather than rendering nothing: a SKU whose
 * `varietyJson` predates the column is still a SKU somebody has to identify in
 * a list, and "—" identifies nothing.
 */
export function describeVariety(sku: Pick<StockSku, "varietyKey" | "varietyJson">): string {
  if (!sku.varietyKey) return "Single SKU";
  if (sku.varietyJson) {
    try {
      const parsed: unknown = JSON.parse(sku.varietyJson);
      if (parsed && typeof parsed === "object") {
        const parts = Object.values(parsed as Record<string, unknown>)
          .filter((v): v is string => typeof v === "string")
          .map((v) => v.charAt(0).toUpperCase() + v.slice(1));
        if (parts.length > 0) return parts.join(" · ");
      }
    } catch {
      // A malformed blob degrades to the raw key — one bad row must never
      // throw the list that is trying to show it.
    }
  }
  return sku.varietyKey
    .split("|")
    .map((p) => p.split(":")[1] ?? p)
    .join(" · ");
}
