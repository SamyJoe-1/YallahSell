import { gql } from "../graphql";

/**
 * The product form's data layer — ONE read, ONE write.
 *
 * The form is the only screen in the dashboard whose save spans three tables,
 * so it is also the only one where a partial submit would leave a listing with
 * a price and nothing to sell. The whole tree therefore goes up in a single
 * mutation and comes back down in a single query, lookups included: six
 * requests before the first field paints is six chances for one to land late
 * and re-render a half-filled form under the user's cursor.
 *
 * MONEY IS A STRING, everywhere below. `<input type="number">` yields a double,
 * and a double written into DECIMAL(12,2) is how 12.10 becomes 12.099999999.
 * The DOM value is already a string — it just must never be parsed on the way
 * out.
 */

export interface ProductSkuForm {
  id?: string;
  code?: string;
  /** Canonical `color:black|size:m`. Empty string for an option-less product. */
  varietyKey: string;
  traderPrice?: string;
  stock: number;
  virtualStock: number;
  shippingLaneId?: number;
  active: boolean;
  /** Present = a seller's private share. Rendered read-only. */
  ownerSellerId?: string;
  /**
   * `dropshipping` | `wholesale` (012). ALWAYS present on a row from the
   * server; new rows created in the form set it explicitly. Never inferred
   * from the absence of a merchant — that guess is wrong for exactly the row
   * that matters.
   */
  saleType: "dropshipping" | "wholesale";
  /** Required on a wholesale row, absent on a drop-shipping one. */
  merchantId?: string;
  /** Resolved server-side for display. Never sent back on save. */
  merchantName?: string;
  /** Trader assigned to this SKU — only on drop-shipping rows (new SKUs). */
  traderId?: number;
}

export interface ProductOfferForm {
  id?: number;
  countryId: number;
  countryCode?: string;
  currencyCode?: string;
  shipsFromCountryId: number;
  defaultTraderPrice?: string;
  compareAtPrice?: string;
  deliveryFeeOverride?: string;
  callcenterFeeOverride?: string;
  markupMinBp?: number;
  markupMaxBp?: number;
  active: boolean;
  sortOrder: number;
  skus: ProductSkuForm[];
  /**
   * CLIENT-ONLY market fields. The form asks for these once per market and
   * derives every SKU row from them (`reconcileSkus` in `OfferEditor`), which
   * is why they are not part of the mutation input — the server receives the
   * derived rows, not the template they came from.
   */
  /** The SKU code new rows default to. */
  baseSku?: string;
  /** The stock new rows default to. */
  baseStock?: number;
  /**
   * The BEFORE price the pricing trio is driven from. `compareAtPrice` is this
   * value once a discount is applied, and `defaultTraderPrice` is always the
   * AFTER price — that mapping is what the storefront reads, so the editable
   * "before" is kept here rather than inferred back out of two columns.
   */
  basePrice?: string;
  /** Discount percent as typed, 0–100. Empty while the field is being cleared. */
  discountPct?: string;
  /** Chosen shipping profile; `shipsFromCountryId` is read off it. */
  laneId?: number;
}

export interface ProductForm {
  id: number;
  titleAr: string;
  titleEn: string;
  titleRu: string;
  slug: string;
  descriptionAr?: string;
  descriptionEn?: string;
  descriptionRu?: string;
  details?: string;
  varieties?: string;
  categoryId?: number;
  thumbnail?: string;
  images: string[];
  video?: string;
  badge?: string;
  code?: string;
  price?: string;
  compareAtPrice?: string;
  availability: boolean;
  isDropshipping: boolean;
  isWholesale: boolean;
  /** Whole-product default for the price gate (017) — hides the price and
   *  shows a "contact our Account Managers" prompt on the storefront instead. */
  showPrice: boolean;
  /** Whole-product stock visibility gate — "Show stock on marketplace". */
  showRequest: boolean;
  sortOrder: number;
  /** JSON array of strings — see `parseKeywords`/`serializeKeywords` in `ProductForm.tsx`. */
  keywords?: string;
  /** Read-only. Status moves only through the approval workflow. */
  status: string;
  statusLabel: string;
  /** Echoed back on save; the server refuses if the row moved meanwhile. */
  updatedAt: string;
  offers: ProductOfferForm[];
  /** Traders assigned to this product (by ID). */
  traderIds: number[];
}

export interface ProductFormData {
  product?: ProductForm;
  categories: Array<{ id: number; label: string }>;
  countries: Array<{
    id: number;
    code: string;
    name: string;
    currencyCode: string;
    currencySymbol?: string;
  }>;
  lanes: Array<{ id: number; fromCountryId: number; toCountryId: number; label: string }>;
  /** Who a wholesale SKU may be attributed to. See AdminMerchantOption. */
  merchants: Array<{ id: string; label: string; username?: string | null }>;
  /** Traders available for SKU assignment on this product. */
  traders: Array<{ id: number; name: string; code: string }>;
}

const FORM_QUERY = `
  query ProductForm($productId: Int) {
    adminProductForm(productId: $productId) {
      product {
        id titleAr titleEn titleRu slug
        descriptionAr descriptionEn descriptionRu
        details varieties categoryId
        thumbnail images video badge code
        price compareAtPrice availability isDropshipping isWholesale showPrice showRequest sortOrder
        keywords
        status statusLabel updatedAt
        offers {
          id countryId countryCode currencyCode shipsFromCountryId
          defaultTraderPrice compareAtPrice
          deliveryFeeOverride callcenterFeeOverride
          markupMinBp markupMaxBp active sortOrder
          skus {
            id code varietyKey traderPrice stock virtualStock
            shippingLaneId active ownerSellerId
            saleType merchantId merchantName traderId
          }
        }
        traderIds
      }
      categories { id label }
      countries { id code name currencyCode currencySymbol }
      lanes { id fromCountryId toCountryId label }
      merchants { id label username }
      traders { id name code }
    }
  }
`;

/** `productId` omitted = the create form (lookups only). */
/** Server-searched merchants for the Services "Add a SKU" picker (whole table, 20 per query). */
export async function searchProductMerchants(
  search: string,
  limit?: number,
): Promise<Array<{ id: string; label: string }>> {
  const res = await gql<{ adminProductMerchants: Array<{ id: string; label: string }> }>(
    `query AdminProductMerchants($search: String, $limit: Int) {
       adminProductMerchants(search: $search, limit: $limit) { id label }
     }`,
    { search: search || null, limit: limit ?? null },
    { auth: true },
  );
  return res.adminProductMerchants;
}

export async function fetchProductForm(productId?: number): Promise<ProductFormData> {
  const res = await gql<{ adminProductForm: ProductFormData }>(
    FORM_QUERY,
    { productId: productId ?? null },
    { auth: true },
  );
  return res.adminProductForm;
}

/**
 * EXACTLY what the wizard sends — no more.
 *
 * `code`, `sortOrder`, `details` and `video` are deliberately absent: the form
 * has no input for them and the server column defaults cover them, so a key
 * here would only be a way to send a value nobody typed.
 * `availability`, `isDropshipping` and `isWholesale` stay because the input
 * type requires them, and all three are hardcoded at the one call site.
 * `badge` is optional — omitted when the Basic Info picker is left on "None".
 */
export interface SaveProductInput {
  id?: number;
  /** Agency only — the merchant the product is created/edited for. */
  merchantId?: string;
  updatedAt?: string;
  titleAr: string;
  titleEn: string;
  titleRu: string;
  slug?: string;
  descriptionAr?: string;
  descriptionEn?: string;
  descriptionRu?: string;
  varieties?: string;
  categoryId?: number;
  badge?: string;
  thumbnail?: string;
  images: string[];
  availability: boolean;
  isDropshipping: boolean;
  isWholesale: boolean;
  keywords?: string;
  /** Traders assigned to this product. */
  traderIds?: number[];
  offers: Array<
    Omit<
      ProductOfferForm,
      | "countryCode"
      | "currencyCode"
      | "baseSku"
      | "baseStock"
      | "laneId"
      | "basePrice"
      | "discountPct"
    >
  >;
}

export async function saveProduct(input: SaveProductInput): Promise<number> {
  const res = await gql<{ adminSaveProduct: number }>(
    `mutation SaveProduct($input: ProductInput!) { adminSaveProduct(input: $input) }`,
    { input },
    { auth: true },
  );
  return res.adminSaveProduct;
}

// ── Approval workflow ────────────────────────────────────────────────────────

export interface ProductTransition {
  to: string;
  label: string;
  /** approve | reject | undo — decides the button's tone. */
  kind: string;
}

export interface ProductStatus {
  status: string;
  label: string;
  /**
   * Computed PER USER by the server: exactly the moves this reviewer may make,
   * right now. The UI renders these and invents none of its own — offering a
   * button the server will refuse is the same defect as no check at all, only
   * later and more confusing.
   */
  transitions: ProductTransition[];
}

export async function fetchProductStatus(productId: number): Promise<ProductStatus> {
  const res = await gql<{ adminProductStatus: ProductStatus }>(
    `query ProductStatus($productId: Int!) {
       adminProductStatus(productId: $productId) {
         status label transitions { to label kind }
       }
     }`,
    { productId },
    { auth: true },
  );
  return res.adminProductStatus;
}

/**
 * Direct publish — a second, standalone door to `accepted_admin` alongside
 * gate-by-gate `transitionProduct`, gated by `products.publish` rather than
 * any of the three approval-gate permissions. See `admin.resolver.ts`
 * `adminPublishProduct` for the server-side rule this wraps.
 */
export async function publishProduct(productId: number): Promise<string> {
  const res = await gql<{ adminPublishProduct: string }>(
    `mutation PublishProduct($productId: Int!) {
       adminPublishProduct(productId: $productId)
     }`,
    { productId },
    { auth: true },
  );
  return res.adminPublishProduct;
}

/**
 * Show / hide the product on the storefront LISTINGS (the `availability`
 * switch). A hidden product's own URL still resolves — this only takes it out
 * of browse / search / collections. Returns the resulting flag.
 */
export async function setProductAvailability(
  productId: number,
  available: boolean,
): Promise<boolean> {
  const res = await gql<{ adminSetProductAvailability: boolean }>(
    `mutation SetProductAvailability($productId: Int!, $available: Boolean!) {
       adminSetProductAvailability(productId: $productId, available: $available)
     }`,
    { productId, available },
    { auth: true },
  );
  return res.adminSetProductAvailability;
}

export async function transitionProduct(
  productId: number,
  to: string,
  note?: string,
): Promise<string> {
  const res = await gql<{ adminTransitionProduct: string }>(
    `mutation TransitionProduct($input: ProductTransitionInput!) {
       adminTransitionProduct(input: $input)
     }`,
    { input: { productId, to, note } },
    { auth: true },
  );
  return res.adminTransitionProduct;
}
