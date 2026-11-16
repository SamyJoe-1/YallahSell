import { gql } from "../graphql";

/**
 * The Pricing dialog's data layer (035, cross-sell reworked in 036).
 *
 * MONEY IS A STRING, everywhere below — the same rule the product form follows.
 * `<input type="number">` yields a double, and a double written into
 * DECIMAL(12,2) is how 12.10 becomes 12.099999999. The DOM value is already a
 * string; it must simply never be parsed on the way out.
 *
 * `minPrice` and `autoPrice` arrive PRE-RESOLVED per row so the form can refuse
 * a bad number under the cursor. They are a convenience, never the gate — the
 * server re-derives and re-checks both on every save.
 */

export interface PricingSkuRow {
  skuId: string;
  code: string;
  variety?: string;
  countryId: number;
  countryCode: string;
  currencySymbol: string;
  /** Drop-shipping: OUR COST (the tooltipped column). Read-only. */
  traderPrice?: string;
  /** Services only — the merchant's own intended selling price. */
  sellPrice?: string;
  /** Empty = auto (drop-shipping) or NOT OFFERED (Services). */
  upSellPrice?: string;
  /**
   * Giveaway flag (044). TRUE = an order line on this SKU is added as a free
   * gift (priced 0, cost charged to the merchant). Per SKU, so drop-shipping
   * and Services carry it independently.
   */
  isFreeGift: boolean;
  /** 116: 'selective' (hand-picked list, default) | 'opened' (every priced SKU). */
  crossSellMode: "selective" | "opened";
  /** How many SKUs THIS sku is cross-sold with (036) — the "View N" count. */
  crossSellCount: number;
  /** `cost + merchant profit + system fee`. Absent on Services rows. */
  minPrice?: string;
  /** `cost + auto uplift` — what an empty drop-shipping field resolves to. */
  autoPrice?: string;
  /**
   * PRIMARY (drop-shipping) only (043). The floor a configured primary selling
   * price may not cross: `cost + operation` (delivery + call-center). Absent
   * when the country has no `country_fees` row.
   */
  primaryMinPrice?: string;
  /**
   * PRIMARY only (043). What an empty "Selling price" resolves to —
   * `primary_margin` applied to the floor, rounded to 1dp. Absent when the
   * country has no `country_fees` row.
   */
  primaryAutoPrice?: string;
}

export interface PricingGroup {
  /** "0" = the platform / drop-shipping group. */
  merchantKey: string;
  merchantLabel?: string;
  saleType: string;
  rows: PricingSkuRow[];
}

export interface ProductPricing {
  productId: number;
  title: string;
  groups: PricingGroup[];
  unconfiguredCountries: string[];
}

const PRICING_FIELDS = `
  productId
  title
  unconfiguredCountries
  groups {
    merchantKey
    merchantLabel
    saleType
    rows {
      skuId code variety countryId countryCode currencySymbol
      traderPrice sellPrice upSellPrice crossSellCount minPrice autoPrice
      primaryMinPrice primaryAutoPrice isFreeGift crossSellMode
    }
  }
`;

export async function fetchProductPricing(productId: number): Promise<ProductPricing> {
  const res = await gql<{ productPricing: ProductPricing }>(
    `query ProductPricing($productId: Int!) { productPricing(productId: $productId) { ${PRICING_FIELDS} } }`,
    { productId },
    { auth: true },
  );
  return res.productPricing;
}

export interface PricingRowInput {
  skuId: string;
  merchantKey: string;
  sellPrice?: string;
  upSellPrice?: string;
  /** Giveaway flag (044) — sent on every submitted row. */
  isFreeGift: boolean;
  /** 116 — sent on every submitted row. */
  crossSellMode: "selective" | "opened";
}

export async function saveProductPricing(
  productId: number,
  rows: PricingRowInput[],
): Promise<number> {
  const res = await gql<{ saveProductPricing: number }>(
    `mutation SaveProductPricing($input: SaveProductPricingInput!) { saveProductPricing(input: $input) }`,
    { input: { productId, rows } },
    { auth: true },
  );
  return res.saveProductPricing;
}

// ── Cross-sell board (036: SKU→SKU, same-country) ────────────────────────────

export interface CrossSellCandidateSku {
  skuId: string;
  code: string;
  variety?: string;
  countryId: number;
  countryCode: string;
  currencySymbol: string;
  traderPrice?: string;
  /** The edge price from the source SKU to this one. Absent = not linked. */
  crossSellPrice?: string;
  minPrice?: string;
  autoPrice?: string;
}

export interface CrossSellCandidate {
  productId: number;
  title: string;
  thumbnail?: string;
  selected: boolean;
  skus: CrossSellCandidateSku[];
}

export interface CrossSellBoard {
  sourceSkuId: string;
  sourceCode: string;
  countryCode: string;
  merchantKey: string;
  /** TRUE on the platform board: new selections pre-fill at cost + uplift. */
  autoFill: boolean;
  candidates: CrossSellCandidate[];
}

/**
 * @param onlySelected  "View" mode — return only what this source SKU is
 *                       already cross-sold with. false = "Add" — the whole
 *                       same-country catalogue.
 */
export async function fetchCrossSellBoard(
  sourceSkuId: string,
  merchantKey: string,
  search: string | undefined,
  onlySelected: boolean,
): Promise<CrossSellBoard> {
  const res = await gql<{ crossSellBoard: CrossSellBoard }>(
    `query CrossSellBoard($sourceSkuId: ID!, $merchantKey: ID!, $search: String, $onlySelected: Boolean) {
      crossSellBoard(sourceSkuId: $sourceSkuId, merchantKey: $merchantKey, search: $search, onlySelected: $onlySelected) {
        sourceSkuId sourceCode countryCode merchantKey autoFill
        candidates {
          productId title thumbnail selected
          skus {
            skuId code variety countryId countryCode currencySymbol
            traderPrice crossSellPrice minPrice autoPrice
          }
        }
      }
    }`,
    { sourceSkuId, merchantKey, search: search ?? null, onlySelected },
    { auth: true },
  );
  return res.crossSellBoard;
}

export async function saveCrossSell(
  sourceSkuId: string,
  merchantKey: string,
  targets: Array<{ skuId: string; price: string }>,
  replace = true,
): Promise<number> {
  const res = await gql<{ saveCrossSell: number }>(
    `mutation SaveCrossSell($input: SaveCrossSellInput!) { saveCrossSell(input: $input) }`,
    { input: { sourceSkuId, merchantKey, targets, replace } },
    { auth: true },
  );
  return res.saveCrossSell;
}
