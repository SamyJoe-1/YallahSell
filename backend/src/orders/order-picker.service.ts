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
import { SellPriceService } from './sell-price.service';
import { SELL_CFG_NS } from './orders.cache';

export type PickerKind = 'primary' | 'up_sell' | 'cross_sell' | 'free_gift';

export interface PickerQuery {
  orderId: bigint;
  kind: PickerKind;
  /**
   * The ROW the picker was opened from, for cross_sell only.
   *
   * Cross-sell is offered per primary line, not per order: clicking
   * "Cross-sell" on a specific product must show that product's OWN
   * cross-sell list (product_links.sourceProductId = this), not the union of
   * every primary line's list. Ignored for every other kind — up-sell and
   * free-gift are not scoped by a source product, and primary has no scope at
   * all.
   */
  sourceProductId?: number | null;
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
   * WHAT THIS LINE WILL COST THE CUSTOMER, already resolved (024).
   *
   * `trader_price + 40%` on a drop-shipping order; the merchant's own manual
   * number on a wholesale one. NULL for `primary` and `free_gift`, which have
   * no per-piece price at all — the same NULL the order table renders as a dash.
   *
   * ▲ THE COST BASIS IS DELIBERATELY NOT IN THIS PAYLOAD. `trader_price` is
   *   what WE pay, and this dialog is open in front of a call-centre agent who
   *   is on the phone to the customer. Same reasoning that took the unit-cost
   *   column off the products table.
   */
  offerPrice: string | null;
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
    sourceProductId?: number | null,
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
      // Scoped to ONE primary line when the caller names it — which is every
      // real caller: the button lives on a row, and "cross-sell of THIS
      // product" is a different, narrower list than "cross-sell of anything on
      // the order". The unscoped fallback below exists only for a caller that
      // has not chosen a row yet (there is none today, but the endpoint should
      // not 500 rather than degrade).
      let roots: number[];
      if (sourceProductId != null) {
        const onOrder = await this.db.orderItem.findFirst({
          where: { orderId, kind: 'primary', productId: sourceProductId },
          select: { productId: true },
        });
        if (!onOrder) {
          throw AppException.validation(
            'That product is not a primary line on this order',
          );
        }
        roots = [sourceProductId];
      } else {
        const rows = await this.db.orderItem.findMany({
          where: { orderId, kind: 'primary' },
          select: { productId: true },
          distinct: ['productId'],
        });
        roots = rows.map((r) => r.productId);
      }
      if (roots.length === 0) return [];
      const links = await this.db.productLink.findMany({
        where: {
          type: 'cross_sell',
          active: true,
          deletedAt: null,
          // ▲ WHOSE LIST (024). On wholesale the merchant owns the stock and
          // therefore owns the cross-sell list; two merchants holding the same
          // product hold two different lists. On drop-shipping this is 0, which
          // is the platform list — every row that existed before the column did.
          merchantKey,
          sourceProductId: { in: roots },
        },
        select: { targetProductId: true },
        distinct: ['targetProductId'],
      });
      const targets = links.map((l) => l.targetProductId);
      if (targets.length === 0) return [];

      // A wholesale target the merchant has never priced is a menu entry that
      // cannot be ordered: `addItem` would refuse it, and a picker that offers
      // something the mutation then refuses is the worst kind of UI. Dropped
      // here instead. No-op on drop-shipping, where everything is priced.
      const priced = await this.sellPrices.pricedProductIds(
        merchantKey,
        targets,
        'cross_sell',
      );
      return targets.filter((id) => priced.has(id));
    }

    // free_gift — the GLOBAL pool (product_links rows with a NULL source), and
    // global on BOTH sides: ck_plinks_gift_global pins gift links to
    // merchant_key 0, because the gift pool is ours to fund and ours to curate.
    const gifts = await this.db.productLink.findMany({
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
    return gifts.map((g) => g.targetProductId);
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
      'ord:picker',
      `v${version}`,
      order.countryId,
      order.merchantKey.toString(),
      q.orderId.toString(),
      q.kind,
      q.sourceProductId ?? 0,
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
        q.sourceProductId ?? null,
      ),
    );
  }

  private async run(
    order: { id: bigint; countryId: number; merchantKey: bigint },
    kind: PickerKind,
    search: string,
    categoryId: number | null,
    limit: number,
    sourceProductId: number | null,
  ): Promise<PickerResult> {
    const productIds = await this.eligibleProductIds(
      order.id,
      order.merchantKey,
      kind,
      sourceProductId,
    );
    if (productIds !== null && productIds.length === 0) {
      return { items: [], categories: [], hasMore: false };
    }

    const where: Prisma.ProductSkuWhereInput = {
      countryId: order.countryId,
      merchantKey: order.merchantKey,
      active: true,
      deletedAt: null,
      // Mirrors resolveSku: a SKU with no trader price has no cost basis and
      // cannot be sold. Offering it would mean a line costed at zero, which
      // inflates every profit figure on the order.
      traderPrice: { not: null },
      // `products`, singular relation with a plural name — that is how the
      // introspected schema names ProductSku's parent, and renaming it there
      // would touch every catalog query for a cosmetic gain.
      products: {
        deletedAt: null,
        ...(categoryId ? { categoryId } : {}),
      },
      ...(productIds ? { productId: { in: productIds } } : {}),
    };

    if (search) {
      where.OR = [
        { code: { contains: search } },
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
        code: true,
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
    //   drop-shipping — arithmetic on a column already in hand, no query.
    //   wholesale     — ONE bulk read for the whole page, never one per row.
    //                   Fifty sequential resolves would be fifty round-trips to
    //                   render one dialog.
    //
    // A wholesale SKU with no price for this kind is REMOVED, not shown greyed
    // out: it is not an option the agent may pick, and the mutation would
    // refuse it. `eligibleProductIds` already dropped whole products with no
    // priced variant; this is the per-variant cut inside a product that has
    // some.
    const isPriced = kind === 'up_sell' || kind === 'cross_sell';
    const wholesale = order.merchantKey !== 0n;

    const priceMap =
      isPriced && wholesale
        ? await this.sellPrices.wholesalePriceMap(
            order.merchantKey,
            page.map((s) => s.id),
            kind,
          )
        : null;

    const items: PickerOption[] = [];
    for (const s of page) {
      let offerPrice: string | null = null;
      if (isPriced) {
        if (priceMap) {
          const manual = priceMap.get(s.id);
          if (manual === undefined) continue; // not offered by this merchant
          offerPrice = manual;
        } else {
          offerPrice = this.sellPrices
            .dropshipPrice(kind, s.traderPrice!)
            .toFixed(2);
        }
      }
      items.push({
        skuId: s.id.toString(),
        productId: s.productId,
        code: s.code,
        titleEn: s.products.titleEn,
        titleAr: s.products.titleAr,
        variety: OrderPickerService.varietyLabel(s.varietyJson),
        thumbnail: s.products.thumbnail,
        categoryId: s.products.categoryId,
        offerPrice,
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
        traderPrice: { not: null },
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
