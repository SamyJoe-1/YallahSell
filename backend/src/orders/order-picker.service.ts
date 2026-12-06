/**
 * The product picker behind "Add Primary", "Add Free-Gift", "Up-sell" and
 * "Cross-sell".
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ THE PICKER AND THE VALIDATOR MUST AGREE, ALWAYS
 * ═════════════════════════════════════════════════════════════════════════════
 * Every row this returns is a row `OrderItemsService.addItem` will accept. The
 * scope filters below mirror `resolveSku` exactly — same country, same merchant
 * pool, same "has a price" rule — because a picker that offers something the
 * mutation then refuses is the worst kind of UI: the agent did nothing wrong
 * and the system says no.
 *
 * That is also why the eligibility rules are re-checked on the way in rather
 * than trusted from here. This list is a convenience; `addItem` is the gate.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ ONE ORDER IS ONE COUNTRY
 * ═════════════════════════════════════════════════════════════════════════════
 * Everything offered is scoped to `orders.country_id` and `orders.merchant_key`.
 * The country makes the single delivery fee correct; the merchant key is the
 * stock pool the order may draw from, and `uq_items_merchant_scope` makes a
 * cross-pool line unstorable anyway. Both are read from the ORDER, never taken
 * from the request — a caller-supplied country is a caller-supplied stock pool.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * COST, AND WHY THE SEARCH IS CACHED RATHER THAN INDEXED HARDER
 * ─────────────────────────────────────────────────────────────────────────────
 * The scope filter (country + merchant pool + active) is an index range; the
 * text match is a residual LIKE over what survives it — a few thousand SKUs per
 * country, which MySQL scans in single-digit milliseconds. What would hurt is
 * doing that on every keystroke of every agent, so the RESULT is cached at the
 * combinatorial tier (§5.1: unbounded keyspace, 6h) keyed by the exact filter
 * signature, and the client debounces. If a country ever carries six figures of
 * SKUs, the upgrade is to route the text half through `ft_products_titles`
 * (see CatalogSearchService) — the shape of this method does not change.
 */

import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { CacheService } from '../cache/cache.service';
import { SellPriceService, SELL_CFG_NS } from '../pricing/sell-price.service';

export type PickerKind = 'primary' | 'up_sell' | 'cross_sell' | 'free_gift';

export interface PickerQuery {
  orderId: bigint;
  kind: PickerKind;
  /**
   * The primary line's SKU the picker was opened from, for cross_sell only
   * (036). Cross-sell is a SKU→SKU edge: the list shown is exactly the targets
   * of `sku_cross_sells` rows whose `source_sku_id` is this. Ignored for every
   * other kind.
   */
  sourceSkuId?: bigint | null;
  search?: string | null;
  categoryId?: number | null;
  limit?: number;
}

export interface PickerOption {
  skuId: string;
  productId: number;
  code: string;
  titleEn: string;
  titleAr: string;
  /** Variety label ("Red / XL") built from the SKU's variety JSON, or null. */
  variety: string | null;
  thumbnail: string | null;
  categoryId: number | null;
  /**
   * WHAT THIS LINE WILL COST THE CUSTOMER, already resolved (024, 035).
   *
   * The stored price for this (owner, SKU) if one is configured; on
   * drop-shipping only, `trader_price + the country's auto-uplift` when none
   * is. NULL for `primary` and `free_gift`, which have no per-piece price at
   * all — the same NULL the order table renders as a dash.
   *
   * ▲ THE COST BASIS IS DELIBERATELY NOT IN THIS PAYLOAD. `trader_price` is
   *   what WE pay, and this dialog is open in front of a call-center agent who
   *   is on the phone to the customer. Same reasoning that took the unit-cost
   *   column off the products table.
   */
  offerPrice: string | null;
  /**
   * PRIMARY picker, drop-shipping only (043). The suggested per-piece selling
   * price for this SKU — configured `sell_price`, else `primary_margin` on
   * `cost + operation`, else `cost + operation`. NULL for every other kind, on
   * wholesale, and when the country has no `country_fees` row. The manual order
   * form multiplies this by qty to pre-fill the order's COD.
   */
  primaryAutoPrice: string | null;
  /** PRIMARY picker, drop-shipping only (043). `cost + operation` — the floor. */
  primaryMinPrice: string | null;
  stock: number;
}

export interface PickerResult {
  items: PickerOption[];
  /** Categories present in this kind's scope — the picker's own filter list. */
  categories: Array<{ id: number; nameEn: string; nameAr: string }>;
  /** True when the scope had more rows than `limit`; refine the search. */
  hasMore: boolean;
}

@Injectable()
export class OrderPickerService {
  /** Combinatorial tier — one key per filter combination (§5.1). */
  private static readonly TTL = 6 * 60 * 60;
  private static readonly DEFAULT_LIMIT = 24;
  private static readonly MAX_LIMIT = 50;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly sellPrices: SellPriceService,
  ) {}

  /**
   * Turn a SKU's variety JSON into one human label.
   *
   * Stored as `{"Colour":"Red","Size":"XL"}`; the picker needs "Red / XL" —
   * the value alone, because the agent is choosing between variants of one
   * product and repeating the attribute name on every row is noise.
   */
  private static varietyLabel(json: string | null): string | null {
    if (!json) return null;
    try {
      const parsed: unknown = JSON.parse(json);
      if (!parsed || typeof parsed !== 'object') return null;
      const parts = Object.values(parsed as Record<string, unknown>)
        .filter((v) => typeof v === 'string' && v.trim() !== '')
        .map((v) => (v as string).trim());
      return parts.length ? parts.join(' / ') : null;
    } catch {
      // A malformed variety string is a display problem, never a 500 on the
      // page an agent is trying to work.
      return null;
    }
  }

  /**
   * Which product ids this kind may offer.
   *
   * `null` means "no product restriction" (primary — anything sold in the
   * country). An EMPTY ARRAY means "nothing is eligible", which is a real and
   * different answer: a cross-sell picker on an order with no primary line has
   * nothing to offer, and must not fall through to offering everything.
   */
  private async eligibleProductIds(
    orderId: bigint,
    merchantKey: bigint,
    kind: PickerKind,
    sourceSkuId?: bigint | null,
  ): Promise<number[] | null> {
    if (kind === 'primary') return null;

    if (kind === 'up_sell') {
      // An up-sell is MORE UNITS of something already on the order. The
      // eligible set is exactly the primary lines' products.
      //
      // Kept for API completeness — the dashboard no longer opens a picker for
      // up-sell at all. Clicking "Up-sell" on a primary row asks only for a
      // quantity and calls addOrderItem with THAT row's own skuId; there is no
      // product to choose because the product is the row itself. A picker here
      // would be asking the agent to re-identify something already on screen.
      const rows = await this.db.orderItem.findMany({
        where: { orderId, kind: 'primary' },
        select: { productId: true },
        distinct: ['productId'],
      });
      return rows.map((r) => r.productId);
    }

    if (kind === 'cross_sell') {
      // SKU→SKU (036). The picker is opened from ONE primary line; its SKU is
      // the source, and the eligible set is exactly the TARGETS of that
      // source's `sku_cross_sells` edges. No source SKU = nothing to offer.
      if (sourceSkuId == null) return [];
      const onOrder = await this.db.orderItem.findFirst({
        where: { orderId, kind: 'primary', skuId: sourceSkuId },
        select: { id: true },
      });
      if (!onOrder) {
        throw AppException.validation(
          'That variant is not a primary line on this order',
        );
      }
      const edges = await this.db.skuCrossSell.findMany({
        where: { merchantKey, sourceSkuId, active: true, deletedAt: null },
        select: { targetSkuId: true },
      });
      if (edges.length === 0) return [];
      // The target SKUs' products — `run` filters SKUs by product id, then the
      // per-SKU price map below drops the non-target variants of those products.
      const targetSkus = await this.db.productSku.findMany({
        where: { id: { in: edges.map((e) => e.targetSkuId) } },
        select: { productId: true },
        distinct: ['productId'],
      });
      return targetSkus.map((s) => s.productId);
    }

    // free_gift — two sources, unioned (044):
    //   • the old GLOBAL pool (product_links, NULL source, merchant_key 0) — a
    //     product-level list, drop-shipping only.
    //   • SKUs flagged `is_free_gift` in THIS order's country + merchant pool,
    //     which is what makes gifts work on Services orders at all.
    // The product-id restriction is not enough on its own — a product may have
    // one flagged SKU and one not — so `run()` re-applies the SKU-level test.
    // Returning `null` here (no restriction) and letting `run()` own the whole
    // rule keeps it in one place.
    return null;
  }

  /**
   * Products in the legacy product-level free-gift pool (044). `merchant_key 0`
   * only — the pool was always drop-shipping — so it contributes nothing to a
   * Services order's picker.
   */
  private async giftPoolProductIds(): Promise<number[]> {
    const rows = await this.db.productLink.findMany({
      where: {
        type: 'free_gift',
        active: true,
        deletedAt: null,
        merchantKey: 0n,
        sourceProductId: null,
      },
      select: { targetProductId: true },
      distinct: ['targetProductId'],
    });
    return rows.map((r) => r.targetProductId);
  }

  async search(q: PickerQuery): Promise<PickerResult> {
    const order = await this.db.order.findFirst({
      where: { id: q.orderId, deletedAt: null },
      select: { id: true, countryId: true, merchantKey: true },
    });
    if (!order) throw AppException.notFound('Order not found');

    const search = (q.search ?? '').trim().slice(0, 60);
    const limit = Math.min(
      Math.max(q.limit ?? OrderPickerService.DEFAULT_LIMIT, 1),
      OrderPickerService.MAX_LIMIT,
    );

    // ▲ THE VERSION IS PART OF THE KEY, and it has to be.
    //
    // This result now depends on `product_sell_prices` and on merchant-scoped
    // `product_links` (024) — configuration that is NOT in the filter
    // signature below. Without the version, a merchant who has just been given
    // a cross-sell price would not see the product appear in his picker for up
    // to six hours, and nobody would connect the two. `bumpVersion('sellcfg')`
    // in the same flow as any write to either table orphans every picker key
    // at once, with no wildcard scan (§5.1).
    const version = await this.cache.version(SELL_CFG_NS);

    // Beyond that, the filter signature IS the key — never the caller's user
    // id, which would shred the hit rate for a payload that is identical for
    // everyone with access to this order (§5.1).
    const key = [
      // `s2` = payload shape. Bump it when `run` starts returning something new
      // (s2: Services primary price) so entries cached by the old code are
      // orphaned instead of being served for up to six hours.
      'ord:picker:s3',
      `v${version}`,
      order.countryId,
      order.merchantKey.toString(),
      q.orderId.toString(),
      q.kind,
      (q.sourceSkuId ?? 0n).toString(),
      q.categoryId ?? 0,
      limit,
      search.toLowerCase(),
    ].join(':');

    return this.cache.getOrLoad(key, OrderPickerService.TTL, () =>
      this.run(
        order,
        q.kind,
        search,
        q.categoryId ?? null,
        limit,
        q.sourceSkuId ?? null,
      ),
    );
  }

  private async run(
    order: { id: bigint; countryId: number; merchantKey: bigint },
    kind: PickerKind,
    search: string,
    categoryId: number | null,
    limit: number,
    sourceSkuId: bigint | null,
  ): Promise<PickerResult> {
    // 116: a cross-sell opened from an OPENED source SKU is not a list at all —
    // the whole same-pool, same-country catalogue (minus the source itself) is
    // the pool, each SKU priced by its up-sell number; unresolvable ones drop.
    const openedCross =
      kind === 'cross_sell' &&
      sourceSkuId != null &&
      (await this.sellPrices.openedSources([sourceSkuId])).has(sourceSkuId);

    const productIds = openedCross
      ? null
      : await this.eligibleProductIds(
      order.id,
      order.merchantKey,
      kind,
      sourceSkuId,
    );
    if (productIds !== null && productIds.length === 0) {
      return { items: [], categories: [], hasMore: false };
    }

    const where: Prisma.ProductSkuWhereInput = {
      countryId: order.countryId,
      merchantKey: order.merchantKey,
      active: true,
      deletedAt: null,
      // Mirrors resolveSku: only a DROP-SHIPPING SKU needs a trader price.
      // A wholesale (merchant-owned) SKU has none and is costed at zero.
      ...(order.merchantKey === 0n ? { traderPrice: { not: null } } : {}),
      // `products`, singular relation with a plural name — that is how the
      // introspected schema names ProductSku's parent, and renaming it there
      // would touch every catalog query for a cosmetic gain.
      products: {
        deletedAt: null,
        ...(categoryId ? { categoryId } : {}),
      },
      ...(productIds ? { productId: { in: productIds } } : {}),
      ...(openedCross ? { id: { not: sourceSkuId! } } : {}),
    };

    // free_gift (044): a SKU is giftable iff it is flagged `is_free_gift`, OR
    // its product sits in the legacy product-level pool. The country + merchant
    // clauses above already scope it to this order's stock pool, so a Services
    // order sees its merchant's flagged SKUs and nothing of ours. `AND` (not a
    // second `where.OR`) so it composes with the search `OR` below.
    if (kind === 'free_gift') {
      const poolIds = await this.giftPoolProductIds();
      where.AND = [
        {
          OR: [
            { isFreeGift: true },
            ...(poolIds.length ? [{ productId: { in: poolIds } }] : []),
          ],
        },
      ];
    }

    if (search) {
      where.OR = [
        { skuList: { code: { contains: search } } },
        { products: { titleEn: { contains: search } } },
        { products: { titleAr: { contains: search } } },
        { products: { code: { contains: search } } },
      ];
    }

    // limit + 1: one extra row answers "is there more" without a COUNT(*) over
    // the filtered set, which would cost more than the page it decorates.
    const rows = await this.db.productSku.findMany({
      where,
      orderBy: [{ productId: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      select: {
        id: true,
        productId: true,
        skuList: { select: { code: true } },
        varietyJson: true,
        traderPrice: true,
        stock: true,
        products: {
          select: {
            titleEn: true,
            titleAr: true,
            thumbnail: true,
            categoryId: true,
          },
        },
      },
    });

    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);

    // ── Price the page ───────────────────────────────────────────────────────
    //
    // `primary` and `free_gift` have no per-piece price, so they are priced
    // NULL and skip the lookup entirely. For the two that do:
    //
    // ONE bulk read for the whole page, never one per row — fifty sequential
    // resolves would be fifty round-trips to render one dialog. Since 035 that
    // applies to BOTH sides: the drop-shipping price is configuration too now
    // (a stored platform row, else the country's uplift), not arithmetic on a
    // column already in hand.
    //
    // A SKU with no price for this kind is REMOVED, not shown greyed out.
    // `eligibleProductIds` already dropped whole products with no priced
    // variant; this is the per-variant cut inside a product that has some.
    const isPriced = kind === 'up_sell' || kind === 'cross_sell';

    // up_sell → the per-(owner, SKU) up-sell config (stored, or the country
    // auto-fill on drop-shipping). cross_sell → the edge price from THIS
    // source SKU (036); a target not on an edge is simply absent.
    const priceMap = !isPriced
      ? null
      : kind === 'cross_sell' && !openedCross
        ? await this.sellPrices.crossSellMap(order.merchantKey, sourceSkuId!)
        : await this.sellPrices.upSellMap(
            order.merchantKey,
            page.map((s) => ({
              id: s.id,
              traderPrice: s.traderPrice ?? new Prisma.Decimal(0),
              countryId: order.countryId,
            })),
          );

    // PRIMARY (043) — drop-shipping only. The suggested per-piece price the
    // manual order form pre-fills the COD from. Unlike up-sell/cross-sell a
    // primary SKU is NEVER dropped for want of a price: the line is always
    // addable, the suggestion is just blank when the country is unconfigured.
    let primaryMap: Map<
      bigint,
      { suggested: string; floor: string | null; source: 'configured' | 'auto' }
    > | null = null;
    if (kind === 'primary' && order.merchantKey === 0n) {
      primaryMap = await this.sellPrices.primaryMap(
        page.map((s) => ({
          id: s.id,
          traderPrice: s.traderPrice ?? new Prisma.Decimal(0),
          countryId: order.countryId,
        })),
      );
    } else if (kind === 'primary') {
      // Services: the merchant's own selling price when set, else his PRIVATE
      // profile's number (116); `primaryMap` resolves both with no floor.
      primaryMap = await this.sellPrices.primaryMap(
        page.map((s) => ({
          id: s.id,
          traderPrice: s.traderPrice ?? new Prisma.Decimal(0),
          countryId: order.countryId,
        })),
        order.merchantKey,
      );
    }

    const items: PickerOption[] = [];
    for (const s of page) {
      let offerPrice: string | null = null;
      if (isPriced) {
        const resolved = priceMap!.get(s.id);
        // NOT OFFERED — dropped, not greyed out. A picker that offers what the
        // mutation then refuses is the worst kind of UI.
        if (resolved === undefined) continue;
        offerPrice = resolved;
      }
      const pm = primaryMap?.get(s.id) ?? null;
      items.push({
        skuId: s.id.toString(),
        productId: s.productId,
        code: s.skuList.code,
        titleEn: s.products.titleEn,
        titleAr: s.products.titleAr,
        variety: OrderPickerService.varietyLabel(s.varietyJson),
        thumbnail: s.products.thumbnail,
        categoryId: s.products.categoryId,
        offerPrice,
        primaryAutoPrice: pm?.suggested ?? null,
        primaryMinPrice: pm?.floor ?? null,
        stock: s.stock,
      });
    }

    return {
      items,
      categories: await this.categories(order, productIds),
      hasMore,
    };
  }

  /**
   * The category filter's own options: only categories that actually have a
   * product in this scope.
   *
   * Listing all 200 categories when the country sells products in nine of them
   * gives the agent 191 ways to empty the list. Computed from the SAME scope
   * minus the search text, so choosing a category never blanks the filter that
   * produced it.
   */
  private async categories(
    order: { countryId: number; merchantKey: bigint },
    productIds: number[] | null,
  ) {
    const groups = await this.db.productSku.findMany({
      where: {
        countryId: order.countryId,
        merchantKey: order.merchantKey,
        active: true,
        deletedAt: null,
        ...(order.merchantKey === 0n ? { traderPrice: { not: null } } : {}),
        products: { deletedAt: null, categoryId: { not: null } },
        ...(productIds ? { productId: { in: productIds } } : {}),
      },
      select: { products: { select: { categoryId: true } } },
      distinct: ['productId'],
      // Bounded: a country with more than 500 distinct products still answers
      // in one index range, and the categories of the first 500 are in practice
      // every category it sells.
      take: 500,
    });

    const ids = [
      ...new Set(
        groups
          .map((g) => g.products.categoryId)
          .filter((id): id is number => id != null),
      ),
    ];
    if (ids.length === 0) return [];

    const cats = await this.db.category.findMany({
      where: { id: { in: ids }, deletedAt: null, active: true },
      orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
      select: { id: true, nameEn: true, nameAr: true },
    });
    return cats;
  }
}
