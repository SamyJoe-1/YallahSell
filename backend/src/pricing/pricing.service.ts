/**
 * THE PRICING DIALOG'S READ AND WRITE (035).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE ONE ASYMMETRY THIS FILE ENFORCES
 * ═════════════════════════════════════════════════════════════════════════════
 * A floor and an auto-fill exist ON DROP-SHIPPING ONLY. Those amounts are our
 * margin rules over our own stock; applying them to a merchant's goods would be
 * us deciding what his margin is. So:
 *
 *   drop-shipping   up-sell / cross-sell price is OPTIONAL, validated against
 *                   `cost + merchantProfit + systemFee`, and auto-filled at
 *                   `cost + autoUplift` when left empty.
 *   Services        every number is the merchant's, unconstrained, and NOTHING
 *                   falls back. Empty up-sell hides up-sell; empty cross-sell
 *                   price hides cross-sell.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ A DROP-SHIPPING PRICE IS REFUSED WHEN ITS COUNTRY IS UNCONFIGURED
 * ═════════════════════════════════════════════════════════════════════════════
 * No configured amounts means no floor, and no floor means the only honest
 * answers are "refuse" or "accept anything". Accepting anything is how an
 * up-sell ends up sold at cost with nothing anywhere reporting it, so this
 * refuses and names the country. Six rows on the Country fees form fix it
 * permanently.
 *
 * COST SHAPE — this is a COLD PATH and is written like one. The dialog opens a
 * few times a day per product and saves less often than that; there is no cache
 * on the read (the numbers it shows are the ones being edited, and a stale
 * editor is worse than a query) and the write is one transaction whose whole
 * job is to be atomic. What it MUST do on the way out is invalidate the two hot
 * caches that read this configuration — see SellPriceService.invalidateConfig.
 */

import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { CacheService } from '../cache/cache.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { ActivityService } from '../activity/activity.service';
import { AuthzService } from '../authz/authz.service';
import { merchantRef } from '../common/merchant-ref';
import { SellPriceService } from './sell-price.service';
import { SellRulesService, type SellRuleRow } from './sell-rules.service';
import type {
  CrossSellBoardModel,
  CrossSellCandidate,
  ProductPricingModel,
  PricingGroup,
  PricingSkuRow,
  SaveCrossSellInput,
  SaveProductPricingInput,
} from './pricing.models';

/** Rows the dialog and the board both need off a SKU. */
const SKU_SELECT = {
  id: true,
  skuList: { select: { code: true } },
  varietyJson: true,
  countryId: true,
  productId: true,
  traderPrice: true,
  saleType: true,
  merchantKey: true,
  merchantId: true,
  isFreeGift: true,
  crossSellMode: true,
  country: { select: { code: true, currencySymbol: true } },
} as const;

@Injectable()
export class PricingService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly rules: SellRulesService,
    private readonly sellPrices: SellPriceService,
    private readonly activity: ActivityService,
    private readonly authz: AuthzService,
    private readonly cache: CacheService,
    private readonly storefront: StorefrontPublisherService,
  ) {}

  /**
   * A sell price / cross-sell edit changes what the admin Products table, the
   * catalog product page and the storefront show. `SellPriceService` only
   * orphans the pricing dialog's own caches (`sellcfg`), so before this the
   * saved price was visible in the dialog and stale everywhere else — in the
   * Redis catalog namespace, the admin list namespace, and the storefront's own
   * page cache — until each TTL ran out. Same three-tier bump every other
   * catalog write does (AdminMutationsService.invalidateCatalog).
   */
  private async invalidateCatalogViews(): Promise<void> {
    await Promise.all([
      this.cache.bumpVersion('catalog'),
      this.cache.bumpVersion('admincount'),
      this.cache.bumpVersion('export'),
      this.cache.bumpVersion('sellcfg'),
    ]);
    this.storefront.publish(['catalog']);
  }

  /**
   * "Red / XL" from the stored variety JSON — the value alone, because the row
   * is already inside one product and repeating the attribute name is noise.
   *
   * A malformed blob degrades to "no variety label" rather than throwing the
   * dialog, the same way every other reader of these LongText JSON columns
   * behaves.
   */
  private static variety(json: string | null): string | undefined {
    if (!json) return undefined;
    try {
      const parsed: unknown = JSON.parse(json);
      if (!parsed || typeof parsed !== 'object') return undefined;
      const parts = Object.values(parsed as Record<string, unknown>)
        .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
        .map((v) => v.trim());
      return parts.length ? parts.join(' / ') : undefined;
    } catch {
      return undefined;
    }
  }

  /** `''` and `null` both mean CLEAR — the dialog need not distinguish them. */
  private static parseMoney(
    raw: string | null | undefined,
    label: string,
  ): Prisma.Decimal | null {
    if (raw === null || raw === undefined || raw.trim() === '') return null;
    let d: Prisma.Decimal;
    try {
      d = new Prisma.Decimal(raw.trim());
    } catch {
      throw AppException.validation(`${label} is not a number.`);
    }
    if (!d.isFinite() || d.isNegative()) {
      throw AppException.validation(`${label} cannot be negative.`);
    }
    return d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Read
  // ───────────────────────────────────────────────────────────────────────────

  async productPricing(
    productId: number,
    viewerId?: bigint | null,
  ): Promise<ProductPricingModel> {
    const canViewPii =
      viewerId == null
        ? false
        : await this.authz.hasAll(viewerId, ['users.viewPii']);
    const product = await this.db.product.findFirst({
      where: { id: productId, deletedAt: null },
      select: { id: true, titleEn: true },
    });
    if (!product) throw AppException.notFound('Product not found.');

    // A merchant-tier caller (`products.request`, no `products.manage`) sees
    // only HIS OWN SKUs here — never the platform's drop-shipping group and
    // never another merchant's.
    const perms =
      viewerId == null ? null : await this.authz.getEffectivePermissions(viewerId);
    const ownOnly =
      viewerId != null &&
      perms !== null &&
      perms.has('products.request') &&
      !perms.has('products.manage');

    const skus = await this.db.productSku.findMany({
      where: {
        productId,
        deletedAt: null,
        ...(ownOnly
          ? { OR: [{ merchantId: viewerId }, { ownerSellerId: viewerId }] }
          : {}),
      },
      orderBy: [{ merchantKey: 'asc' }, { countryId: 'asc' }, { id: 'asc' }],
      select: SKU_SELECT,
    });

    // ONE read for every stored price on this product, keyed by
    // (merchantKey, skuId) — never one lookup per row. A 40-SKU product sold by
    // three merchants is 120 rows on screen and would be 120 queries.
    const stored = await this.db.productSellPrice.findMany({
      where: { productId, deletedAt: null },
      select: {
        skuId: true,
        merchantKey: true,
        sellPrice: true,
        upSellPrice: true,
      },
    });
    const byRow = new Map<string, (typeof stored)[number]>();
    for (const s of stored) byRow.set(`${s.merchantKey}:${s.skuId}`, s);

    const rules = await this.rules.all();
    // 116: each Services merchant's PRIVATE rules, for the Auto placeholders.
    const privRules = new Map<string, Awaited<ReturnType<SellRulesService['forMerchant']>>>();
    for (const k of new Set(skus.filter((s) => s.merchantKey !== 0n).map((s) => s.merchantKey))) {
      privRules.set(k.toString(), await this.rules.forMerchant(k));
    }
    const merchantLabels = await this.merchantLabels(
      [...new Set(skus.map((s) => s.merchantId).filter((m): m is bigint => m !== null))],
      canViewPii,
    );

    // Cross-sell edge counts PER SOURCE SKU (036) — the number on each row's
    // "View N" button. One grouped read for the whole dialog.
    const xsellCounts = await this.db.skuCrossSell.groupBy({
      by: ['sourceSkuId'],
      where: {
        sourceSkuId: { in: skus.map((s) => s.id) },
        active: true,
        deletedAt: null,
      },
      _count: { _all: true },
    });
    const countBySku = new Map(
      xsellCounts.map((x) => [x.sourceSkuId.toString(), x._count._all]),
    );

    const unconfigured = new Set<string>();
    const groups = new Map<string, PricingGroup>();

    for (const sku of skus) {
      const key = sku.merchantKey.toString();
      const platform = sku.merchantKey === 0n;
      let group = groups.get(key);
      if (!group) {
        group = {
          merchantKey: key,
          merchantLabel: platform
            ? undefined
            : (merchantLabels.get(sku.merchantId!) ?? `#${key}`),
          saleType: sku.saleType,
          rows: [],
        };
        groups.set(key, group);
      }

      const row = byRow.get(`${key}:${sku.id}`);
      const cost = sku.traderPrice ?? new Prisma.Decimal(0);
      const bounds = platform
        ? SellRulesService.derive(
            rules[sku.countryId] as SellRuleRow | undefined,
            cost,
          )
        : { floor: null, autoFill: null };
      // PRIMARY (043) — a separate calculation off `cost + operation`. Only the
      // platform group has a primary line.
      const privAuto = platform
        ? null
        : SellRulesService.derivePrimary(privRules.get(key)?.[sku.countryId], cost).auto;
      // Up-sell / cross-sell auto on Services = cost + Auto uplift.
      const privUpAuto = platform
        ? null
        : SellRulesService.derive(privRules.get(key)?.[sku.countryId], cost).autoFill;
      const primary = platform
        ? SellRulesService.derivePrimary(rules[sku.countryId], cost)
        : { floor: null, auto: privAuto };

      // Reported only for the group that actually depends on the amounts. A
      // wholesale row in an unconfigured country is not broken — it never
      // consults them.
      if (platform && bounds.autoFill === null) {
        unconfigured.add(sku.country.code);
      }

      const out: PricingSkuRow = {
        skuId: sku.id.toString(),
        code: sku.skuList.code,
        variety: PricingService.variety(sku.varietyJson),
        countryId: sku.countryId,
        countryCode: sku.country.code,
        currencySymbol: sku.country.currencySymbol ?? '',
        traderPrice: sku.traderPrice?.toFixed(2),
        sellPrice: row?.sellPrice?.toFixed(2),
        upSellPrice: row?.upSellPrice?.toFixed(2),
        crossSellCount: countBySku.get(sku.id.toString()) ?? 0,
        minPrice: bounds.floor?.toFixed(2),
        // Services (116): the same private-profile number prices up-sell too.
        autoPrice: (platform ? bounds.autoFill : privUpAuto)?.toFixed(2),
        primaryMinPrice: primary.floor?.toFixed(2),
        primaryAutoPrice: primary.auto?.toFixed(2),
        isFreeGift: sku.isFreeGift,
        crossSellMode: sku.crossSellMode,
      };
      group.rows.push(out);
    }

    return {
      productId,
      title: product.titleEn,
      // Platform first — it is the group most products have, and the one an
      // admin opening this dialog is looking for.
      groups: [...groups.values()].sort((a, b) =>
        a.merchantKey === '0' ? -1 : b.merchantKey === '0' ? 1 : a.merchantKey.localeCompare(b.merchantKey),
      ),
      unconfiguredCountries: [...unconfigured].sort(),
    };
  }

  /**
   * id → the uniform `#<id> <username>` / `#<id>` label, one query for the
   * whole dialog. `canViewPii` (the caller's `users.viewPii`) gates the
   * username half — see `merchantRef`.
   */
  private async merchantLabels(
    ids: bigint[],
    canViewPii: boolean,
  ): Promise<Map<bigint, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db.users.findMany({
      where: { id: { in: ids } },
      select: { id: true, username: true },
    });
    return new Map(
      rows.map((u) => [u.id, merchantRef(u.id, u.username, canViewPii)]),
    );
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Write — the two price columns the dialog owns
  // ───────────────────────────────────────────────────────────────────────────

  async saveProductPricing(
    input: SaveProductPricingInput,
    actorId: bigint,
  ): Promise<number> {
    if (input.rows.length === 0) return 0;
    if (input.rows.length > 500) {
      throw AppException.validation('Too many rows in one save.');
    }

    const skuIds = input.rows.map((r) => BigInt(r.skuId));
    const skus = await this.db.productSku.findMany({
      where: { id: { in: skuIds }, productId: input.productId, deletedAt: null },
      select: SKU_SELECT,
    });
    const bySku = new Map(skus.map((s) => [s.id, s]));
    const rules = await this.rules.all();

    // ── Validate EVERYTHING before writing ANYTHING ──────────────────────────
    //
    // The dialog saves a whole grid. Half of it applied and half refused would
    // leave the admin looking at a form he cannot tell the state of, so every
    // row is checked first and the transaction below only executes work already
    // known to be legal.
    type Planned = {
      skuId: bigint;
      merchantKey: bigint;
      merchantId: bigint | null;
      countryId: number;
      sellPrice: Prisma.Decimal | null;
      upSellPrice: Prisma.Decimal | null;
      isFreeGift: boolean;
      /** True only when `isFreeGift` differs from what the SKU currently holds. */
      freeGiftDirty: boolean;
      crossSellMode: 'selective' | 'opened';
      modeDirty: boolean;
    };
    const planned: Planned[] = [];

    for (const r of input.rows) {
      const skuId = BigInt(r.skuId);
      const sku = bySku.get(skuId);
      if (!sku) {
        throw AppException.validation(`SKU ${r.skuId} is not part of this product.`);
      }
      // The owner comes from the SKU, never from the request. A caller-supplied
      // merchant key is a caller-supplied stock pool — the same rule the order
      // picker follows for country and merchant.
      if (sku.merchantKey.toString() !== r.merchantKey) {
        throw AppException.validation(`SKU ${sku.skuList.code} does not belong to that account.`);
      }

      const mode = r.crossSellMode;
      if (mode !== 'selective' && mode !== 'opened') {
        throw AppException.validation('Cross-sell mode must be selective or opened.');
      }

      const platform = sku.merchantKey === 0n;
      const sellPrice = PricingService.parseMoney(r.sellPrice, 'Price');
      const upSellPrice = PricingService.parseMoney(r.upSellPrice, 'Up-sell price');

      if (platform && sellPrice !== null) {
        // 043: a drop-shipping SKU CAN now carry a configured PRIMARY selling
        // price (the 035 `ck_sellprice_sell_scope` block was dropped). It may
        // not sit below `cost + operation`.
        const { floor } = SellRulesService.derivePrimary(
          rules[sku.countryId],
          sku.traderPrice ?? new Prisma.Decimal(0),
        );
        if (floor === null) {
          throw AppException.validation(
            `${sku.country.code} has no operation fee configured (Country fees form), so a primary selling price for ${sku.skuList.code} cannot be validated.`,
          );
        }
        if (sellPrice.lessThan(floor)) {
          throw AppException.validation(
            `${sku.skuList.code}: the selling price cannot be below ${floor.toFixed(2)} (${sku.country.code}).`,
          );
        }
      }

      if (platform && upSellPrice !== null) {
        const { floor } = SellRulesService.derive(
          rules[sku.countryId] as SellRuleRow | undefined,
          sku.traderPrice ?? new Prisma.Decimal(0),
        );
        if (floor === null) {
          throw AppException.validation(
            `${sku.country.code} has no pricing amounts configured, so ${sku.skuList.code} cannot be priced. Set the merchant profit and system fee for that country first.`,
          );
        }
        if (upSellPrice.lessThan(floor)) {
          throw AppException.validation(
            `${sku.skuList.code}: the up-sell price cannot be below ${floor.toFixed(2)} (${sku.country.code}).`,
          );
        }
      }

      planned.push({
        skuId,
        merchantKey: sku.merchantKey,
        merchantId: sku.merchantId,
        countryId: sku.countryId,
        sellPrice,
        upSellPrice,
        isFreeGift: r.isFreeGift,
        freeGiftDirty: r.isFreeGift !== sku.isFreeGift,
        crossSellMode: mode,
        modeDirty: mode !== sku.crossSellMode,
      });
    }

    // One SKU can change its price row AND its free-gift flag in the same save;
    // it is still ONE variant touched, so count distinct SKUs, not writes.
    const touched = new Set<string>();
    await this.db.$transaction(async (tx) => {
      for (const p of planned) {
        // The free-gift flag is a `product_skus` column, not part of the price
        // row — updated on its own so it survives the "both prices cleared ⇒
        // delete the row" branch below. Only touched when it actually changed,
        // so opening the dialog and pressing Save does not re-timestamp every
        // SKU.
        if (p.freeGiftDirty || p.modeDirty) {
          await tx.productSku.update({
            where: { id: p.skuId },
            data: {
              ...(p.freeGiftDirty ? { isFreeGift: p.isFreeGift } : {}),
              ...(p.modeDirty ? { crossSellMode: p.crossSellMode } : {}),
            },
          });
          touched.add(p.skuId.toString());
        }

        const existing = await tx.productSellPrice.findUnique({
          where: {
            merchantKey_skuId: { merchantKey: p.merchantKey, skuId: p.skuId },
          },
          select: { id: true },
        });

        // A row asserting nothing is DELETED, not stored as NULLs —
        // `ck_sellprice_any` refuses that row anyway, and "no row" is what every
        // reader already interprets correctly. Since 036 the row holds only the
        // up-sell and (wholesale) selling price; cross-sell lives elsewhere and
        // never keeps this row alive.
        if (p.sellPrice === null && p.upSellPrice === null) {
          if (existing) {
            await tx.productSellPrice.delete({ where: { id: existing.id } });
            touched.add(p.skuId.toString());
          }
          continue;
        }

        await tx.productSellPrice.upsert({
          where: {
            merchantKey_skuId: { merchantKey: p.merchantKey, skuId: p.skuId },
          },
          create: {
            merchantKey: p.merchantKey,
            merchantId: p.merchantId,
            skuId: p.skuId,
            productId: input.productId,
            countryId: p.countryId,
            sellPrice: p.sellPrice,
            upSellPrice: p.upSellPrice,
          },
          update: { sellPrice: p.sellPrice, upSellPrice: p.upSellPrice, active: true },
        });
        touched.add(p.skuId.toString());
      }
    });

    // Both hot caches, one flow with the write (§5.1).
    const keys = [...new Set(planned.map((p) => p.merchantKey))];
    for (const key of keys) {
      await this.sellPrices.invalidateMany(
        key,
        planned.filter((p) => p.merchantKey === key).map((p) => p.skuId),
      );
    }

    await this.invalidateCatalogViews();

    const changed = touched.size;
    const giftChanges = planned.filter((p) => p.freeGiftDirty).length;
    this.activity.record({
      action: 'product.pricing_changed',
      entityType: 'product',
      entityId: BigInt(input.productId),
      summary:
        `Sell pricing updated for ${changed} SKU(s)` +
        (giftChanges ? `, free-gift flag changed on ${giftChanges}` : ''),
      actorId,
    });

    return changed;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Cross-sell window
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * The candidate board for one SOURCE SKU (036).
   *
   * ▲ COUNTRY IS THE HARD SCOPE. Everything shown sits in the source SKU's
   *   country and the source SKU's pool (`merchantKey`) — a cross-country pair
   *   is not even storable (`fk_xsell_*_country`), so it is not offered.
   *
   *   platform (0)  every OTHER drop-shipping SKU in that country.
   *   merchant      only the merchant's own SKUs in that country.
   *
   * `onlySelected` is the "View" mode: return just the SKUs this source is
   * already cross-sold with. false is "Add": the whole same-country list, the
   * linked ones flagged `selected`.
   */
  async crossSellBoard(
    viewerId: bigint,
    sourceSkuId: bigint,
    merchantKey: bigint,
    search?: string | null,
    onlySelected = false,
  ): Promise<CrossSellBoardModel> {
    const platform = merchantKey === 0n;
    const term = (search ?? '').trim().slice(0, 60);

    // "View" (`onlySelected`) is a read — the already-linked list, gated with
    // the query at `products.view`. "Add" enumerates the whole same-country
    // catalogue with cost-derived floors on it: that is the write-side tool,
    // so it demands `products.pricing` the same way `saveCrossSell` does.
    if (!onlySelected && !(await this.authz.hasAll(viewerId, ['products.pricing']))) {
      throw AppException.forbidden();
    }

    const source = await this.db.productSku.findFirst({
      where: { id: sourceSkuId, merchantKey, deletedAt: null },
      select: { id: true, skuList: { select: { code: true } }, countryId: true, country: { select: { code: true } } },
    });
    if (!source) throw AppException.notFound('Source variant not found.');

    // Every active edge from this source. Drives both modes: "View" IS this
    // set, "Add" flags it inside the wider list.
    const edges = await this.db.skuCrossSell.findMany({
      where: { merchantKey, sourceSkuId, active: true, deletedAt: null },
      select: { targetSkuId: true, unitPrice: true },
    });
    const priced = new Map(
      edges.map((e) => [e.targetSkuId.toString(), e.unitPrice.toFixed(2)]),
    );
    const linkedSkuIds = edges.map((e) => e.targetSkuId);

    const candidateSkus = await this.db.productSku.findMany({
      where: {
        merchantKey,
        active: true,
        deletedAt: null,
        // ▲ SAME COUNTRY, and it is not negotiable.
        countryId: source.countryId,
        id: onlySelected
          ? { in: linkedSkuIds.length ? linkedSkuIds : [-1n] }
          : { not: sourceSkuId },
        products: {
          deletedAt: null,
          ...(platform ? { isDropshipping: true } : {}),
          ...(term && !onlySelected
            ? {
                OR: [
                  { titleEn: { contains: term } },
                  { titleAr: { contains: term } },
                  { code: { contains: term } },
                ],
              }
            : {}),
        },
      },
      orderBy: [{ productId: 'desc' }, { id: 'asc' }],
      // ~30 cards, no pager (owner's call): un-searched shows the most recent
      // handful, SEARCH reaches the rest. "View" is never capped — a source
      // with 60 cross-sells shows all 60.
      take: onlySelected ? 500 : 30,
      select: {
        ...SKU_SELECT,
        products: { select: { id: true, titleEn: true, thumbnail: true } },
      },
    });

    const rules = await this.rules.all();
    const linkedProducts = new Set(
      candidateSkus
        .filter((s) => priced.has(s.id.toString()))
        .map((s) => s.productId),
    );

    const byProduct = new Map<number, CrossSellCandidate>();
    for (const sku of candidateSkus) {
      let card = byProduct.get(sku.productId);
      if (!card) {
        card = {
          productId: sku.productId,
          title: sku.products.titleEn,
          thumbnail: sku.products.thumbnail ?? undefined,
          selected: linkedProducts.has(sku.productId),
          skus: [],
        };
        byProduct.set(sku.productId, card);
      }
      // No product price: still listed, just no suggested price or minimum.
      const bounds = platform && sku.traderPrice
        ? SellRulesService.derive(
            rules[sku.countryId] as SellRuleRow | undefined,
            sku.traderPrice,
          )
        : { floor: null, autoFill: null };

      card.skus.push({
        skuId: sku.id.toString(),
        code: sku.skuList.code,
        variety: PricingService.variety(sku.varietyJson),
        countryId: sku.countryId,
        countryCode: sku.country.code,
        currencySymbol: sku.country.currencySymbol ?? '',
        traderPrice: sku.traderPrice?.toFixed(2),
        crossSellPrice: priced.get(sku.id.toString()),
        minPrice: bounds.floor?.toFixed(2),
        autoPrice: bounds.autoFill?.toFixed(2),
      });
    }

    return {
      sourceSkuId: source.id.toString(),
      sourceCode: source.skuList.code,
      countryCode: source.country.code,
      merchantKey: merchantKey.toString(),
      autoFill: platform,
      candidates: [...byProduct.values()],
    };
  }

  /**
   * Replace one SOURCE SKU's cross-sell list, priced on the edge, IN ONE
   * TRANSACTION (036).
   *
   * The list arrives WHOLE: targets not in it are retired, targets in it are
   * (re)activated with their price. Deactivating rather than deleting keeps
   * `uq_xsell_edge` from fighting a re-add and preserves the soft-delete story.
   */
  async saveCrossSell(
    input: SaveCrossSellInput,
    actorId: bigint,
  ): Promise<number> {
    const merchantKey = BigInt(input.merchantKey);
    const platform = merchantKey === 0n;
    const sourceSkuId = BigInt(input.sourceSkuId);
    if (input.targets.length > 200) {
      throw AppException.validation('Too many cross-sell targets in one save.');
    }

    const source = await this.db.productSku.findFirst({
      where: { id: sourceSkuId, merchantKey, deletedAt: null },
      select: { id: true, countryId: true, merchantId: true },
    });
    if (!source) throw AppException.notFound('Source variant not found.');

    const skuIds = input.targets.map((t) => BigInt(t.skuId));
    const skus = skuIds.length
      ? await this.db.productSku.findMany({
          where: { id: { in: skuIds }, merchantKey, deletedAt: null },
          select: SKU_SELECT,
        })
      : [];
    const bySku = new Map(skus.map((s) => [s.id, s]));
    const rules = await this.rules.all();

    type PlannedTarget = { targetSkuId: bigint; price: Prisma.Decimal };
    const planned: PlannedTarget[] = [];

    for (const t of input.targets) {
      const targetSkuId = BigInt(t.skuId);
      const sku = bySku.get(targetSkuId);
      if (!sku) {
        throw AppException.validation(`SKU ${t.skuId} is not available to this account.`);
      }
      if (targetSkuId === sourceSkuId) {
        // A SKU beside itself is an up-sell, not a cross-sell — different line,
        // different rule.
        throw AppException.validation('A variant cannot cross-sell itself.');
      }
      if (sku.countryId !== source.countryId) {
        // Structurally refused by fk_xsell_target_country too; a sentence here
        // rather than a driver error.
        throw AppException.validation(
          `${sku.skuList.code} is in a different country and cannot be cross-sold from this variant.`,
        );
      }
      const price = PricingService.parseMoney(t.price, 'Cross-sell price');
      if (price === null) {
        throw AppException.validation(`${sku.skuList.code}: a selected cross-sell needs a price.`);
      }
      if (platform && sku.traderPrice) {
        const { floor } = SellRulesService.derive(
          rules[sku.countryId] as SellRuleRow | undefined,
          sku.traderPrice,
        );
        if (floor === null) {
          throw AppException.validation(
            `${sku.country.code} has no pricing amounts configured, so ${sku.skuList.code} cannot be priced.`,
          );
        }
        if (price.lessThan(floor)) {
          throw AppException.validation(
            `${sku.skuList.code}: the cross-sell price cannot be below ${floor.toFixed(2)} (${sku.country.code}).`,
          );
        }
      }
      planned.push({ targetSkuId, price });
    }

    const keepIds = planned.map((p) => p.targetSkuId);

    await this.db.$transaction(async (tx) => {
      if (input.replace !== false) {
        await tx.skuCrossSell.updateMany({
          where: {
            merchantKey,
            sourceSkuId,
            deletedAt: null,
            ...(keepIds.length ? { targetSkuId: { notIn: keepIds } } : {}),
          },
          data: { active: false },
        });
      }

      for (const p of planned) {
        await tx.skuCrossSell.upsert({
          where: {
            merchantKey_sourceSkuId_targetSkuId: {
              merchantKey,
              sourceSkuId,
              targetSkuId: p.targetSkuId,
            },
          },
          create: {
            merchantKey,
            merchantId: platform ? null : merchantKey,
            sourceSkuId,
            targetSkuId: p.targetSkuId,
            countryId: source.countryId,
            unitPrice: p.price,
          },
          update: { unitPrice: p.price, active: true, deletedAt: null },
        });
      }
    });

    // Same freshness path cross-sell used before it moved: drop the source
    // SKU's per-key entry and bump the picker's version namespace.
    await this.sellPrices.invalidateMany(merchantKey, [sourceSkuId]);
    await this.invalidateCatalogViews();

    this.activity.record({
      action: 'product.cross_sell_changed',
      entityType: 'product',
      entityId: sourceSkuId,
      summary: `Cross-sell list for SKU ${input.sourceSkuId} set to ${planned.length} variant(s)`,
      actorId,
    });

    return planned.length;
  }
}
