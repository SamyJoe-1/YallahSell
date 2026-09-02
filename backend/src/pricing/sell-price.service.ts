/**
 * WHAT AN UP-SELL OR A CROSS-SELL COSTS, AND WHETHER IT IS OFFERED AT ALL.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ ONE PLACE. THE PICKER, THE VALIDATOR, THE BUTTON AND THE PRICING DIALOG
 *   ALL ASK THIS FILE.
 * ═════════════════════════════════════════════════════════════════════════════
 * Two implementations of a pricing rule eventually disagree, and the first
 * symptom is an order that costs something other than the number the agent read
 * down the phone.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE TWO KINDS, AND HOW THEY DIFFER SINCE 036
 * ═════════════════════════════════════════════════════════════════════════════
 *
 *   UP-SELL — per (owner, SKU) in `product_sell_prices.up_sell_price`.
 *     drop-shipping (key 0): stored value if set, else
 *                            `trader_price + CountryFee.sellAutoUplift`,
 *                            floored at `+ merchantProfit + systemFee`.
 *     wholesale     (key ≠0): stored value or NOT OFFERED — nothing falls back
 *                            onto goods that are not ours.
 *
 *   CROSS-SELL — a SKU→SKU EDGE in `sku_cross_sells`, price ON THE EDGE (036).
 *     There is no fallback and no derivation here: the edge exists with its
 *     `unit_price`, or the cross-sell is not offered. Same-country and
 *     same-pool are structural (`fk_xsell_*`), so this file never re-checks
 *     them — it only reads the price.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * CACHE POLICY (§5.1)
 * ═════════════════════════════════════════════════════════════════════════════
 * The UP-SELL per-(owner, SKU) value is cached at the product tier, keyed
 * `sell:price:{merchantKey}:{skuId}`, `del`-invalidated on write. The
 * CROSS-SELL edges are NOT key-cached individually — the picker's own 6h result
 * cache already fronts them, orphaned by the `sellcfg` version bump every
 * cross-sell write performs.
 */

import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import type { Prisma as PrismaNS } from '../prisma/catalog/generated';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { SellRulesService } from './sell-rules.service';

export type PricedKind = 'up_sell' | 'cross_sell';

/**
 * The cache namespace bumped whenever sell configuration moves. Declared HERE
 * rather than in `orders/orders.cache` (which re-exports it) so the dependency
 * points one way: orders → pricing, never back.
 */
export const SELL_CFG_NS = 'sellcfg';

export type SellPrice =
  | {
      offered: true;
      unitPrice: PrismaNS.Decimal;
      /** True when the number was stored, not derived from the country uplift. */
      configured: boolean;
    }
  | { offered: false; reason: SellPriceRefusal };

export type SellPriceRefusal =
  /** Wholesale up-sell, and this merchant has set no price. */
  | 'no_wholesale_price'
  /** Drop-shipping up-sell, and the SKU's country has no auto-uplift. */
  | 'no_country_rule'
  /** Cross-sell, and there is no edge from this source SKU to this target. */
  | 'no_cross_sell_link';

@Injectable()
export class SellPriceService {
  /** Product tier (§5.1). Freshness comes from invalidateMany(), not this. */
  private static readonly TTL = 7 * 24 * 60 * 60;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly rules: SellRulesService,
  ) {}

  private static key(merchantKey: bigint, skuId: bigint): string {
    return `sell:price:${merchantKey.toString()}:${skuId.toString()}`;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // UP-SELL
  // ───────────────────────────────────────────────────────────────────────────

  /** The cached up-sell string for one (owner, SKU), or null. A miss caches. */
  private async upSellConfigured(
    merchantKey: bigint,
    skuId: bigint,
  ): Promise<string | null> {
    return this.cache.getOrLoad(
      SellPriceService.key(merchantKey, skuId),
      SellPriceService.TTL,
      async () => {
        const row = await this.db.productSellPrice.findFirst({
          where: { merchantKey, skuId, active: true, deletedAt: null },
          select: { upSellPrice: true },
        });
        return row?.upSellPrice?.toFixed(2) ?? null;
      },
    );
  }

  /**
   * Price one line.
   *
   * `traderPrice` / `countryId` are passed in — every caller already holds the
   * SKU. For `cross_sell`, `sourceSkuId` is REQUIRED: the price lives on the
   * source→target edge, not on the target alone.
   */
  async resolve(
    merchantKey: bigint,
    skuId: bigint,
    kind: PricedKind,
    traderPrice: PrismaNS.Decimal,
    countryId: number,
    sourceSkuId?: bigint,
  ): Promise<SellPrice> {
    if (kind === 'cross_sell') {
      if (sourceSkuId === undefined) {
        return { offered: false, reason: 'no_cross_sell_link' };
      }
      const edge = await this.db.skuCrossSell.findFirst({
        where: {
          merchantKey,
          sourceSkuId,
          targetSkuId: skuId,
          active: true,
          deletedAt: null,
        },
        select: { unitPrice: true },
      });
      if (!edge) return { offered: false, reason: 'no_cross_sell_link' };
      return { offered: true, unitPrice: edge.unitPrice, configured: true };
    }

    const stored = await this.upSellConfigured(merchantKey, skuId);
    if (stored !== null) {
      return { offered: true, unitPrice: new Prisma.Decimal(stored), configured: true };
    }
    if (merchantKey !== 0n) return { offered: false, reason: 'no_wholesale_price' };

    const { autoFill } = await this.rules.bounds(countryId, traderPrice);
    if (autoFill === null) return { offered: false, reason: 'no_country_rule' };
    return { offered: true, unitPrice: autoFill, configured: false };
  }

  /**
   * UP-SELL price for a whole page of SKUs — the picker's bulk form.
   *
   * ONE query, never one per row. A SKU absent from the map is NOT OFFERED
   * (wholesale unpriced, or drop-shipping in an unconfigured country).
   */
  async upSellMap(
    merchantKey: bigint,
    skus: readonly { id: bigint; traderPrice: PrismaNS.Decimal; countryId: number }[],
  ): Promise<Map<bigint, string>> {
    const out = new Map<bigint, string>();
    if (skus.length === 0) return out;

    const rows = await this.db.productSellPrice.findMany({
      where: {
        merchantKey,
        skuId: { in: skus.map((s) => s.id) },
        active: true,
        deletedAt: null,
      },
      select: { skuId: true, upSellPrice: true },
    });
    const seen = new Map<bigint, string | null>();
    for (const r of rows) seen.set(r.skuId, r.upSellPrice?.toFixed(2) ?? null);

    const rules = merchantKey === 0n ? await this.rules.all() : null;

    for (const sku of skus) {
      const stored = seen.get(sku.id) ?? null;
      void this.cache
        .set(SellPriceService.key(merchantKey, sku.id), stored, SellPriceService.TTL)
        .catch(() => undefined);

      if (stored !== null) {
        out.set(sku.id, stored);
        continue;
      }
      if (rules === null) continue;
      const { autoFill } = SellRulesService.derive(rules[sku.countryId], sku.traderPrice);
      if (autoFill !== null) out.set(sku.id, autoFill.toFixed(2));
    }
    return out;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // CROSS-SELL (036)
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Every active cross-sell edge from one SOURCE SKU: targetSkuId → price
   * string. The picker and the order document both read this; a target absent
   * from the map is not cross-sold from this source.
   */
  async crossSellMap(
    merchantKey: bigint,
    sourceSkuId: bigint,
  ): Promise<Map<bigint, string>> {
    const edges = await this.db.skuCrossSell.findMany({
      where: { merchantKey, sourceSkuId, active: true, deletedAt: null },
      select: { targetSkuId: true, unitPrice: true },
    });
    return new Map(edges.map((e) => [e.targetSkuId, e.unitPrice.toFixed(2)]));
  }

  /**
   * Which of these SOURCE SKUs have at least one active cross-sell edge — the
   * question behind the Cross-sell button on an order row. One grouped read.
   */
  async crossSellSources(
    merchantKey: bigint,
    sourceSkuIds: readonly bigint[],
  ): Promise<Set<bigint>> {
    if (sourceSkuIds.length === 0) return new Set();
    const rows = await this.db.skuCrossSell.findMany({
      where: {
        merchantKey,
        sourceSkuId: { in: [...sourceSkuIds] },
        active: true,
        deletedAt: null,
      },
      select: { sourceSkuId: true },
      distinct: ['sourceSkuId'],
    });
    return new Set(rows.map((r) => r.sourceSkuId));
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Invalidation — the freshness mechanism; the TTLs only reclaim (§5.1)
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * ▲ CALL IN THE SAME FLOW AS EVERY WRITE to `product_sell_prices` or
   *   `sku_cross_sells`. Drops the per-(owner, SKU) up-sell entries AND bumps
   *   the picker's version namespace — its result cache carries none of this
   *   configuration in its key, so a version bump is the only thing that
   *   orphans a stale board without a wildcard scan.
   */
  async invalidateMany(
    merchantKey: bigint,
    skuIds: readonly bigint[],
  ): Promise<void> {
    await Promise.all(
      skuIds.map((id) =>
        this.cache.del(SellPriceService.key(merchantKey, id)).catch(() => undefined),
      ),
    );
    await this.cache.bumpVersion(SELL_CFG_NS);
  }

  /** Single-key form, kept for callers that touch exactly one SKU. */
  async invalidateConfig(merchantKey: bigint, skuId?: bigint): Promise<void> {
    if (skuId !== undefined) {
      await this.cache.del(SellPriceService.key(merchantKey, skuId));
    }
    await this.cache.bumpVersion(SELL_CFG_NS);
  }
}
