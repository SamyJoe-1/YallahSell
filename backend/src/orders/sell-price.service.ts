/**
 * WHAT AN UP-SELL OR A CROSS-SELL COSTS, AND WHETHER IT IS OFFERED AT ALL.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ ONE PLACE. THE PICKER, THE VALIDATOR AND THE BUTTON ALL ASK THIS FILE.
 * ═════════════════════════════════════════════════════════════════════════════
 * Three call sites need the same answer: the picker (what may I list?), the add
 * mutation (may I store this, and at what price?), and the order document
 * (should the button even render?). Two implementations of a pricing rule
 * eventually disagree, and the first symptom is an order that costs something
 * other than the number the agent read down the phone.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE TWO BUSINESSES, AND WHY THEY DO NOT SHARE A FALLBACK
 * ═════════════════════════════════════════════════════════════════════════════
 *
 *   DROP-SHIPPING  (order.merchantKey === 0)
 *     We own the stock, so we own the numbers:
 *
 *         unit price = trader_price + 40%      (both kinds, everything)
 *
 *     Nothing is configured, so nothing can be missing. `offered` is therefore
 *     ALWAYS true on this side and the Up-sell button is never hidden. The
 *     cross-sell LIST can still be empty — that is a different question, asked
 *     of `product_links`, and it is the only thing that hides Cross-sell here.
 *
 *   WHOLESALE  (order.merchantKey !== 0)
 *     The merchant owns the stock, so he owns the numbers: both prices are set
 *     by hand, per account, in `product_sell_prices`.
 *
 *     ▲ THERE IS NO FALLBACK, ON PURPOSE. A missing price does not mean "use
 *       40%", it means THIS MERCHANT DOES NOT OFFER THAT, and the button must
 *       not render. Falling back would invent a price out of our margin rules
 *       and apply it to goods that are not ours — the single worst failure
 *       this file can have, and the reason `resolve` returns a discriminated
 *       result instead of a nullable number that a caller could `?? 0` away.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * CACHE POLICY (§5.1)
 * ═════════════════════════════════════════════════════════════════════════════
 * Product tier, 7d, keyed `sell:price:{merchantKey}:{skuId}` — configuration
 * read on every picker open and every order document, written a few times a
 * week. TTL is not the freshness mechanism here: `invalidate()` runs in the
 * same flow as every write, and the 7d only reclaims keys nobody returns to.
 *
 * The DROP-SHIPPING path issues NO QUERY AND TOUCHES NO CACHE — the answer is
 * arithmetic on a number the caller already holds. Caching a multiplication
 * would cost a network round-trip to save a microsecond.
 */

import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import type { Prisma as PrismaNS } from '../prisma/catalog/generated';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { DROPSHIP_MARKUP_BP, markedUpUnitPrice } from './order-money';
import { SELL_CFG_NS } from './orders.cache';

/** The two kinds this file prices. Primary and free_gift have no rate. */
export type PricedKind = 'up_sell' | 'cross_sell';

/**
 * The answer, as a discriminated union rather than `Decimal | null`.
 *
 * A nullable number invites `?? something`, and on the wholesale side there is
 * no `something` — "no price" is a business answer that must reach the UI
 * intact, not a gap for a caller to paper over.
 */
export type SellPrice =
  | {
      offered: true;
      unitPrice: PrismaNS.Decimal;
      /** Basis points of markup, snapshotted onto the line. 0 = set outright. */
      rateBp: number;
    }
  | { offered: false; reason: 'no_wholesale_price' };

const NOT_OFFERED: SellPrice = {
  offered: false,
  reason: 'no_wholesale_price',
};

interface WholesalePrices {
  upSell: string | null;
  crossSell: string | null;
}

@Injectable()
export class SellPriceService {
  /** Product tier (§5.1). Freshness comes from invalidate(), not from this. */
  private static readonly TTL = 7 * 24 * 60 * 60;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  private static key(merchantKey: bigint, skuId: bigint): string {
    return `sell:price:${merchantKey.toString()}:${skuId.toString()}`;
  }

  /**
   * The merchant's configured pair for one SKU, or nulls.
   *
   * Cached as STRINGS, never as Decimal: `JSON.stringify` turns a decimal.js
   * instance into `{"s":1,"e":2,"d":[140]}` and `JSON.parse` hands that back as
   * a plain object, so the value that came out of Redis would not be the value
   * that went in. Strings round-trip exactly and rebuild losslessly.
   */
  private async wholesalePrices(
    merchantKey: bigint,
    skuId: bigint,
  ): Promise<WholesalePrices> {
    return this.cache.getOrLoad(
      SellPriceService.key(merchantKey, skuId),
      SellPriceService.TTL,
      async () => {
        const row = await this.db.productSellPrice.findFirst({
          where: {
            merchantKey,
            skuId,
            active: true,
            deletedAt: null,
          },
          select: { upSellPrice: true, crossSellPrice: true },
        });
        // A MISS IS CACHED TOO, as a pair of nulls. "This merchant has not
        // priced this SKU" is the common case on a large catalogue and the one
        // an uncached lookup would re-ask MySQL on every picker open.
        return {
          upSell: row?.upSellPrice?.toFixed(2) ?? null,
          crossSell: row?.crossSellPrice?.toFixed(2) ?? null,
        };
      },
    );
  }

  /**
   * The drop-shipping price, synchronously — `trader_price + 40%`.
   *
   * Exposed so the picker can price a whole page without awaiting anything,
   * WITHOUT restating the rule in a second file. It is the one number this
   * service exists to be the only source of; a `markedUpUnitPrice(...)` call
   * copied into the picker would be a second place to forget to change.
   */
  dropshipPrice(kind: PricedKind, traderPrice: PrismaNS.Decimal): PrismaNS.Decimal {
    return markedUpUnitPrice(traderPrice, DROPSHIP_MARKUP_BP[kind]);
  }

  /**
   * Price one line.
   *
   * `traderPrice` is passed in rather than fetched: every caller has already
   * loaded the SKU (the picker to list it, `addItem` to validate it), and
   * re-reading it here would be a second query for a column already in hand.
   */
  async resolve(
    merchantKey: bigint,
    skuId: bigint,
    kind: PricedKind,
    traderPrice: PrismaNS.Decimal,
  ): Promise<SellPrice> {
    if (merchantKey === 0n) {
      return {
        offered: true,
        unitPrice: this.dropshipPrice(kind, traderPrice),
        rateBp: DROPSHIP_MARKUP_BP[kind],
      };
    }

    const prices = await this.wholesalePrices(merchantKey, skuId);
    const raw = kind === 'up_sell' ? prices.upSell : prices.crossSell;
    if (raw === null) return NOT_OFFERED;

    return {
      offered: true,
      unitPrice: new Prisma.Decimal(raw),
      // Set outright by the merchant — derived from no rate, so the snapshot
      // records none. `rate_bp = 4000` on a wholesale line would claim we
      // computed it, and we did not.
      rateBp: 0,
    };
  }

  /**
   * Which of these SKUs this merchant has priced for `kind` — the bulk form,
   * for the picker.
   *
   * ▲ ONE QUERY FOR THE WHOLE PAGE, never one per row. The picker returns up to
   *   50 SKUs; 50 sequential `resolve` calls would be 50 round-trips on the
   *   cache and, on a cold key, 50 on MySQL. This reads them together and
   *   fills the per-SKU cache entries on the way through, so the `addItem`
   *   that follows the agent's click is already warm.
   *
   * Returns a map of skuId → price string. A SKU absent from the map is not
   * offered. Drop-shipping never reaches this: every SKU is priced there, so
   * the caller skips the call entirely.
   */
  async wholesalePriceMap(
    merchantKey: bigint,
    skuIds: readonly bigint[],
    kind: PricedKind,
  ): Promise<Map<bigint, string>> {
    const out = new Map<bigint, string>();
    if (merchantKey === 0n || skuIds.length === 0) return out;

    const rows = await this.db.productSellPrice.findMany({
      where: {
        merchantKey,
        skuId: { in: [...skuIds] },
        active: true,
        deletedAt: null,
      },
      select: { skuId: true, upSellPrice: true, crossSellPrice: true },
    });

    const seen = new Map<bigint, WholesalePrices>();
    for (const r of rows) {
      seen.set(r.skuId, {
        upSell: r.upSellPrice?.toFixed(2) ?? null,
        crossSell: r.crossSellPrice?.toFixed(2) ?? null,
      });
    }

    for (const skuId of skuIds) {
      const p = seen.get(skuId) ?? { upSell: null, crossSell: null };
      // Warm the single-key entries this bulk read just answered. Fire and
      // forget: a cache write that fails must not fail the picker.
      void this.cache
        .set(
          SellPriceService.key(merchantKey, skuId),
          p,
          SellPriceService.TTL,
        )
        .catch(() => undefined);
      const raw = kind === 'up_sell' ? p.upSell : p.crossSell;
      if (raw !== null) out.set(skuId, raw);
    }
    return out;
  }

  /**
   * Does this merchant price ANY variant of these products for `kind`?
   *
   * The question behind the Cross-sell button on a wholesale order: a link to a
   * product whose every SKU is unpriced is a menu entry that cannot be ordered,
   * so the target is dropped from the list rather than offered and then
   * refused.
   *
   * Rides `idx_sellprice_product (merchant_key, product_id, active)`, which is
   * why `product_id` is denormalized onto the table — otherwise this is a join
   * back through `product_skus` on the picker's hot path.
   */
  async pricedProductIds(
    merchantKey: bigint,
    productIds: readonly number[],
    kind: PricedKind,
  ): Promise<Set<number>> {
    if (merchantKey === 0n || productIds.length === 0) {
      // Drop-shipping prices everything; the caller should not have asked, but
      // answering "all of them" is the honest degradation rather than "none".
      return new Set(productIds);
    }
    const column =
      kind === 'up_sell'
        ? { upSellPrice: { not: null } }
        : { crossSellPrice: { not: null } };

    const rows = await this.db.productSellPrice.findMany({
      where: {
        merchantKey,
        productId: { in: [...productIds] },
        active: true,
        deletedAt: null,
        ...column,
      },
      select: { productId: true },
      distinct: ['productId'],
    });
    return new Set(rows.map((r) => r.productId));
  }

  /**
   * ▲ CALL THIS IN THE SAME FLOW AS EVERY WRITE to `product_sell_prices` OR
   *   `product_links` — the admin editor and the request-approval transaction.
   *   This is the freshness mechanism; the TTLs are only the reclaim.
   *
   * TWO caches sit in front of this configuration and both have to move:
   *
   *   1. the per-(merchant, SKU) price entry here, dropped by key;
   *   2. the PICKER's own 6h result cache, whose key carries none of this
   *      configuration in its filter signature. It is orphaned wholesale by a
   *      version bump rather than a wildcard scan (§5.1) — otherwise a
   *      merchant handed a new cross-sell price would not see the product in
   *      his picker for up to six hours, and nobody would connect the two.
   *
   * `skuId` is optional because a link change has no SKU: the list moved, not
   * a price. That case bumps (2) alone.
   */
  async invalidateConfig(merchantKey: bigint, skuId?: bigint): Promise<void> {
    if (skuId !== undefined) {
      await this.cache.del(SellPriceService.key(merchantKey, skuId));
    }
    await this.cache.bumpVersion(SELL_CFG_NS);
  }
}
