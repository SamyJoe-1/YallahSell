/**
 * THE PER-COUNTRY AMOUNTS THAT BOUND AN UP-SELL OR CROSS-SELL PRICE (035).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHAT THESE THREE NUMBERS ARE
 * ═════════════════════════════════════════════════════════════════════════════
 *
 *   floor    = traderPrice + merchantProfit + systemFee
 *   autofill = traderPrice + autoUplift
 *
 * In SAR: `+13` and `+23`. FLAT AMOUNTS, not percentages, and that is the whole
 * point of 035 — the work of taking the call, packing one extra piece and
 * delivering it costs the same whether the piece is worth 10 or 1000, so a
 * percentage over-charges the expensive item and under-charges the cheap one.
 *
 * The floor arrives as TWO columns because the two halves are two different
 * things: one is the merchant's margin and one is ours. Internal accounting
 * needs them apart, for exactly the reason `country_fees` already keeps
 * `delivery_fee` and `callcenter_fee` apart. `floor()` returns the SUM and the
 * split never leaves this file — not in a payload, not in a tooltip.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ NULL IS "NOT CONFIGURED", AND IT IS REFUSED RATHER THAN DEFAULTED
 * ═════════════════════════════════════════════════════════════════════════════
 * Every method here returns `null` for a country whose amounts were never
 * filled in, and every caller must treat that as "this cannot be priced
 * automatically" — never as zero. A zero floor permits an up-sell sold at cost;
 * a zero uplift makes every auto-filled price BE cost. Both are a whole margin
 * lost to a missing row, and neither raises so much as a warning. The DEFAULT 0
 * this file exists to avoid is the actual bug.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * CACHE POLICY (§5.1)
 * ═════════════════════════════════════════════════════════════════════════════
 * Reference tier: the WHOLE TABLE as one document, `pricing:sellrules:all`, TTL
 * 30d. Six rows, read on every picker page and every price validation, written
 * when an admin edits a country's fees perhaps twice a year. Freshness is
 * `invalidate()` in the same flow as that write — the TTL only reclaims the key
 * if nobody ever comes back.
 */

import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';

/** One country's three amounts, as exact decimal strings. */
export interface SellRuleRow {
  merchantProfit: string | null;
  systemFee: string | null;
  autoUplift: string | null;
}

/**
 * What the caller actually needs, resolved: the two derived amounts, or null
 * when the country is unconfigured.
 */
export interface SellBounds {
  /** traderPrice + merchantProfit + systemFee. NULL = no floor configured. */
  floor: Prisma.Decimal | null;
  /** traderPrice + autoUplift. NULL = no auto-fill configured. */
  autoFill: Prisma.Decimal | null;
}

export const SELL_RULES_KEY = 'pricing:sellrules:all';

@Injectable()
export class SellRulesService {
  /** Reference tier (§5.1) — six rows that change twice a year. */
  private static readonly TTL = 30 * 24 * 60 * 60;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  /**
   * The whole table, one document, countryId → amounts.
   *
   * Held as STRINGS, never as Decimal: `JSON.stringify` turns a decimal.js
   * instance into `{"s":1,"e":2,"d":[130]}` and `JSON.parse` hands that back as
   * a plain object, so what came out of Redis would not be what went in.
   * Strings round-trip exactly and rebuild losslessly — the same rule
   * SellPriceService follows for the same reason.
   */
  async all(): Promise<Record<number, SellRuleRow>> {
    return this.cache.getOrLoad(SELL_RULES_KEY, SellRulesService.TTL, async () => {
      const rows = await this.db.countryFee.findMany({
        where: { deletedAt: null },
        select: {
          countryId: true,
          sellMerchantProfit: true,
          sellSystemFee: true,
          sellAutoUplift: true,
        },
      });
      const out: Record<number, SellRuleRow> = {};
      for (const r of rows) {
        out[r.countryId] = {
          merchantProfit: r.sellMerchantProfit?.toFixed(2) ?? null,
          systemFee: r.sellSystemFee?.toFixed(2) ?? null,
          autoUplift: r.sellAutoUplift?.toFixed(2) ?? null,
        };
      }
      // `active` is NOT filtered here, unlike in the catalog's fee lookup. A
      // country switched inactive still has live orders being worked, and the
      // agent on that call needs the floor his price is checked against. An
      // inactive country stops taking NEW orders; it does not stop being a
      // country whose existing ones can be priced.
      return out;
    });
  }

  /**
   * The two derived bounds for one SKU's country and cost.
   *
   * `traderPrice` is passed in rather than fetched: every caller already holds
   * the SKU row, and re-reading a column that is in hand is a query bought for
   * nothing.
   */
  async bounds(
    countryId: number,
    traderPrice: Prisma.Decimal,
  ): Promise<SellBounds> {
    const rules = (await this.all())[countryId];
    return SellRulesService.derive(rules, traderPrice);
  }

  /**
   * The synchronous form, for a caller that has already loaded `all()` — the
   * picker prices up to fifty rows and must not await once per row.
   */
  static derive(
    rules: SellRuleRow | undefined,
    traderPrice: Prisma.Decimal,
  ): SellBounds {
    if (!rules) return { floor: null, autoFill: null };

    // BOTH halves are required for a floor. One half configured and the other
    // NULL is a half-finished admin edit, and treating the missing half as zero
    // would produce a floor that is quietly too low — the exact silent
    // under-pricing this whole design refuses.
    const floor =
      rules.merchantProfit !== null && rules.systemFee !== null
        ? traderPrice
            .add(new Prisma.Decimal(rules.merchantProfit))
            .add(new Prisma.Decimal(rules.systemFee))
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
        : null;

    const autoFill =
      rules.autoUplift !== null
        ? traderPrice
            .add(new Prisma.Decimal(rules.autoUplift))
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
        : null;

    return { floor, autoFill };
  }

  /**
   * ▲ CALL THIS IN THE SAME FLOW AS ANY WRITE TO THE THREE `country_fees`
   *   COLUMNS. This is the freshness mechanism; the 30d TTL is only the
   *   reclaim.
   */
  async invalidate(): Promise<void> {
    await this.cache.del(SELL_RULES_KEY);
  }
}
