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
 * The floor arrives as TWO amounts because the two halves are two different
 * things: one is the merchant's margin and one is ours. Internal accounting
 * needs them apart. `derive()` returns the SUM and the split never leaves this
 * file — not in a payload, not in a tooltip.
 *
 * SOURCE (037): the one `MarginProfile` row for each country, managed on
 * Finance → Margin Profiles. Until 037 these three amounts were columns on
 * `country_fees`, edited on the Shipping-Lanes fee form.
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
 * Reference tier: one document, `pricing:sellrules:all`, TTL 30d — the one
 * profile per country, read on every picker page and every price validation,
 * written when an admin edits a Margin Profile. Freshness is `invalidate()` in
 * the same flow as that write (MarginProfileService calls it); the TTL only
 * reclaims the key if nobody ever comes back.
 */

import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { applyPrimaryMargin, readPrimaryMargin } from './primary-margin';

/**
 * One country's amounts, as exact decimal strings.
 *
 * The first three are the UP-SELL / CROSS-SELL policy (035/037). The last two
 * are the PRIMARY policy (043) and are read by a different code path — see
 * `derivePrimary`. They are carried in the same document because it is the same
 * six rows, the same reference tier and the same invalidation.
 */
export interface SellRuleRow {
  merchantProfit: string | null;
  systemFee: string | null;
  autoUplift: string | null;
  /**
   * `country_fees.delivery_fee + callcenter_fee` (043). NULL/absent = the
   * country has no `country_fees` row, which makes the primary path REFUSE to
   * auto-price it — never treat as zero. Optional only so the up-sell tests can
   * keep passing three-field literals to `derive`; the loader always sets it.
   */
  operationFee?: string | null;
  /** Raw `margin_profiles.primary_margin` JSON, or null. See `primary-margin.ts`. */
  primaryMargin?: unknown;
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

/**
 * The PRIMARY line's two numbers (043).
 *
 *   floor = traderPrice + operation                  — the minimum a primary
 *                                                       selling price may be
 *   auto  = that, with `primary_margin` applied,      — what the field pre-fills
 *           rounded to 1dp, never below the floor        at
 *
 * Both NULL when the country has no `country_fees` row — refused, not defaulted.
 */
export interface PrimaryBounds {
  floor: Prisma.Decimal | null;
  auto: Prisma.Decimal | null;
}

export const SELL_RULES_KEY = 'pricing:sellrules:all';
/** Version namespace for every merchant's PRIVATE rules document (116). */
export const PRIVATE_RULES_NS = 'sellrules-private';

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
    return this.cache.getOrLoad(SELL_RULES_KEY, SellRulesService.TTL, () =>
      this.load(0n),
    );
  }

  /**
   * One owner's rules, countryId → amounts (116).
   *   key 0  → the PUBLIC profiles (drop-shipping) == `all()`.
   *   key M  → merchant M's PRIVATE profiles (Services). A country where he has
   *            no private profile is simply ABSENT — there is no fallback onto
   *            the public policy, which prices OUR goods, not his.
   * Namespace-versioned so one `invalidate()` orphans every merchant's document.
   */
  async forMerchant(merchantKey: bigint): Promise<Record<number, SellRuleRow>> {
    if (merchantKey === 0n) return this.all();
    const v = await this.cache.version(PRIVATE_RULES_NS);
    return this.cache.getOrLoad(
      `pricing:sellrules:p${v}:${merchantKey.toString()}`,
      SellRulesService.TTL,
      () => this.load(merchantKey),
    );
  }

  /**
   * 128 — the ACTIVE agency a merchant belongs to, or null. Raw SQL: `agencies`
   * lives beside `users` but is not a catalog model. Cold path (one lookup per
   * cached merchant document, 24h+), so no extra cache.
   */
  private async agencyOf(merchantKey: bigint): Promise<bigint | null> {
    if (merchantKey === 0n) return null;
    const rows = await this.db.$queryRaw<{ agency_id: bigint }[]>`
      SELECT u.agency_id FROM users u
        JOIN agencies a ON a.user_id = u.agency_id AND a.active = 1
       WHERE u.id = ${merchantKey} AND u.agency_id IS NOT NULL LIMIT 1`;
    return rows.length ? BigInt(rows[0].agency_id) : null;
  }

  private async load(merchantKey: bigint): Promise<Record<number, SellRuleRow>> {
    {
      // 128 — owners considered: the merchant's OWN private rows win; for a
      // country he has none, his agency's row applies (still no fallback onto
      // the PUBLIC policy). Public (key 0) reads only agency-less public rows —
      // agency rows also carry merchant_key 0, so `agencyKey: 0` is mandatory.
      const agencyId = await this.agencyOf(merchantKey);
      // Two small tables, merged by country_id:
      //   • margin_profiles (037/043) — one row per country (`uq_margin_country`)
      //   • country_fees   (005)     — one row per country, `operation` = the
      //                                sum of delivery + call-center
      // A country may have EITHER, NEITHER or BOTH. Absent halves stay null and
      // every `derive*` treats null as "not configured" — never as zero.
      const [profiles, fees] = await Promise.all([
        this.db.marginProfile.findMany({
          where: {
            OR: [
              { merchantKey, agencyKey: 0n },
              ...(agencyId !== null ? [{ merchantKey: 0n, agencyKey: agencyId }] : []),
            ],
          },
          select: {
            countryId: true,
            agencyKey: true,
            merchantProfit: true,
            systemFee: true,
            autoUplift: true,
            primaryMargin: true,
          },
        }),
        this.db.countryFee.findMany({
          where: { active: true, deletedAt: null },
          select: { countryId: true, deliveryFee: true, callcenterFee: true },
        }),
      ]);

      const out: Record<number, SellRuleRow> = {};
      const row = (id: number): SellRuleRow =>
        (out[id] ??= {
          merchantProfit: null,
          systemFee: null,
          autoUplift: null,
          operationFee: null,
          primaryMargin: null,
        });

      // Agency rows first, the merchant's own rows last: own overrides per country.
      profiles.sort((a, b) => (a.agencyKey !== 0n ? 0 : 1) - (b.agencyKey !== 0n ? 0 : 1));
      for (const p of profiles) {
        const r = row(p.countryId);
        r.merchantProfit = p.merchantProfit?.toFixed(2) ?? null;
        r.systemFee = p.systemFee?.toFixed(2) ?? null;
        r.autoUplift = p.autoUplift?.toFixed(2) ?? null;
        r.primaryMargin = p.primaryMargin ?? null;
      }
      for (const f of fees) {
        // A PRIVATE document only has the countries the merchant HAS a profile
        // for — fees alone must not conjure a policy (116).
        if (merchantKey !== 0n && !out[f.countryId]) continue;
        row(f.countryId).operationFee = f.deliveryFee
          .plus(f.callcenterFee)
          .toFixed(2);
      }
      return out;
    }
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

  // ───────────────────────────────────────────────────────────────────────────
  // PRIMARY (drop-shipping) — a SEPARATE calculation (043). Does not consult
  // merchantProfit / systemFee / autoUplift.
  // ───────────────────────────────────────────────────────────────────────────

  /** The primary floor + auto-fill for one SKU's country and cost. */
  async primaryBounds(
    countryId: number,
    traderPrice: Prisma.Decimal,
  ): Promise<PrimaryBounds> {
    return SellRulesService.derivePrimary((await this.all())[countryId], traderPrice);
  }

  /** Synchronous form, for a caller that already holds `all()` (the picker). */
  static derivePrimary(
    rules: SellRuleRow | undefined,
    traderPrice: Prisma.Decimal,
  ): PrimaryBounds {
    // No `country_fees` row ⇒ no operation fee ⇒ nothing to build a primary
    // price on. Refuse, the same way `derive` refuses a missing margin profile.
    if (!rules || rules.operationFee == null) return { floor: null, auto: null };

    const floor = traderPrice
      .add(new Prisma.Decimal(rules.operationFee))
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    // Margin applies to `floor` (price + operation); a BY-RANGE band is chosen
    // by `traderPrice` (the product price alone).
    const auto = applyPrimaryMargin(
      floor,
      readPrimaryMargin(rules.primaryMargin),
      traderPrice,
    );
    return { floor, auto };
  }

  /**
   * ▲ CALL THIS IN THE SAME FLOW AS ANY WRITE TO A MARGIN PROFILE OR TO
   *   `country_fees`. This is the freshness mechanism; the 30d TTL is only the
   *   reclaim.
   */
  async invalidate(): Promise<void> {
    await this.cache.del(SELL_RULES_KEY);
    await this.cache.bumpVersion(PRIVATE_RULES_NS);
    // The order picker's 6h result cache carries none of this configuration in
    // its key; it is orphaned by the `sellcfg` version bump that a
    // `product_sell_prices` write already performs. A margin-profile or a
    // country-fees edit changes what the picker's primary / up-sell suggestions
    // resolve to, so bump the same namespace here.
    await this.cache.bumpVersion('sellcfg');
  }
}
