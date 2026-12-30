/**
 * The products section of the order view: primary lines, up-sells, cross-sells
 * and free gifts.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE EDITOR IS OPEN IN `pending` AND `processing`. NOWHERE ELSE.
 * ─────────────────────────────────────────────────────────────────────────────
 * Past that point the lines are the basis of a stock movement and a profit
 * figure. Editing them afterwards is the vulnerability the whole section is
 * built to prevent: confirm (stock leaves), edit the lines up, and the order
 * now carries units nobody deducted. Reset is the only way back, and Reset
 * gives the stock back first.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT EACH KIND MEANS, AND WHAT IT IS ALLOWED TO POINT AT
 * ─────────────────────────────────────────────────────────────────────────────
 *   primary     the marketer's own lines. NO unit price — revenue for all of
 *               them together is `orders.primaryTotal`, one number he declared.
 *   up_sell     MORE UNITS OF A SKU ALREADY ON THE ORDER as a primary line.
 *               That is what the button means, and it is why no parent pointer
 *               is needed: the join is `skuId`, and 4 primary + 12 up-sell is
 *               16 units of one SKU.
 *   cross_sell  a DIFFERENT product, and only one reachable from a primary
 *               product's `product_links` list IN THIS ORDER'S MERCHANT SCOPE
 *               (024). The link is ONE-DIRECTIONAL: X → Y does not imply
 *               Y → X, so entering Y and expecting X's list is the
 *               misunderstanding the schema refuses to encode.
 *   free_gift   from the GLOBAL pool (`product_links` rows with a NULL source).
 *               Priced at zero, and global on BOTH sides of the business —
 *               `ck_plinks_gift_global` pins gift links to merchant_key 0.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * PRICE COMES FROM ONE PLACE, AND IT IS NOT THIS FILE
 * ─────────────────────────────────────────────────────────────────────────────
 * `SellPriceService` owns the whole rule (035): the configured price for this
 * (owner, SKU), else — on drop-shipping only — `trader_price + the country's
 * auto-uplift`, and NOT OFFERED when neither exists. That last case is REFUSED
 * here rather than filled in from our margin rules: inventing a price for goods
 * that are not ours is the worst outcome available, and it is why the picker
 * hides those options rather than listing them for this method to reject.
 *
 * The one rule this file DOES own is `vetOverride` — who may type a price over
 * that answer, and how low. See it for why a Services line is not repriceable
 * from the order page at all.
 *
 * Every one of those checks is BELT. The braces are the composite foreign keys
 * on `order_items`: a line physically cannot reference a SKU outside the
 * order's merchant scope, whatever this file does.
 */

import { OrderMoneyRollupService } from './order-money-rollup.service';
import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import { ActorLabelService } from './actor-label.service';
import {
  AGENT_PERF_CACHE_NS,
  INSIGHTS_CACHE_NS,
  ORDER_LIST_NS,
  orderCacheKey,
  orderFinKey,
  REPORTS_CACHE_NS,
  bumpOrderViews,
} from './orders.cache';
import { WALLET_LIST_NS } from '../wallet/wallet.cache';
import { rollUp, type LineInput } from './order-money';
// Gift limit switched off (owner's call): any user, any quantity.
// import { giftRatioError } from './free-gift-ratio';
import { SellPriceService } from '../pricing/sell-price.service';
import { SellRulesService } from '../pricing/sell-rules.service';
import { basketLock, finalPriceLock, type OrderStatus } from './order-status';
import { lockOrder } from './order-lock';

type Tx = Prisma.TransactionClient;
type Kind = 'primary' | 'up_sell' | 'cross_sell' | 'free_gift';

export interface AddItemInput {
  orderId: bigint;
  skuId: bigint;
  kind: Kind;
  qty: number;
  /** Operator override. Ignored for primary (no price) and free_gift (zero). */
  unitPrice?: string | null;
  /**
   * The caller holds `orders.sellPrice.edit` — the grant to change an up-sell /
   * cross-sell unit price (lower-risk than `orders.primaryTotal.edit`, so it can
   * be handed to agents). The resolver computes it; the SERVICE enforces it.
   */
  canEditPrice?: boolean;
}

@Injectable()
export class OrderItemsService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly activity: ActivityService,
    private readonly cache: CacheService,
    private readonly actorLabels: ActorLabelService,
    private readonly sellPrices: SellPriceService,
    private readonly sellRules: SellRulesService,
    private readonly rollup: OrderMoneyRollupService,
  ) {}

  /**
   * Recompute and persist the order's rollups.
   *
   * Called after EVERY line change, inside the same transaction, so
   * `grandTotal` can never disagree with the lines that produced it. These are
   * denormalized columns and the lines are the truth — but the list screen
   * reads the columns, and a list that disagrees with the detail page is the
   * bug users report as "the totals are wrong".
   */
  private async recompute(
    tx: Tx,
    orderId: bigint,
    keepLift = false,
  ): Promise<void> {
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: {
        primaryTotal: true,
        finalTotal: true,
        deductCost: true,

        feeFree: true,
        feePayerId: true,
        liftTotal: true,
      },
    });
    const lines = await tx.orderItem.findMany({
      where: { orderId },
      select: { kind: true, qty: true, unitCost: true, unitPrice: true },
    });
    const t = rollUp(lines as LineInput[], order.primaryTotal, order.deductCost);
    // keepLift: the lift was set by hand through the Final price (final −
    // primary) and must survive a primary-total edit — grand = primary + that
    // lift. Costs still come from the lines.
    if (keepLift) {
      t.liftTotal = order.liftTotal;
      t.grandTotal = order.primaryTotal.add(order.liftTotal);
    }
    await tx.order.update({
      where: { id: orderId },
      data: {
        primaryCostTotal: t.primaryCostTotal,
        liftTotal: t.liftTotal,
        liftCostTotal: t.liftCostTotal,
        freeGiftCost: t.freeGiftCost,
        grandTotal: t.grandTotal,
        // Revenue lift changed ⇒ the final price changes with it. When an
        // override is set (always, on imported orders), re-base it onto the new
        // primary + lift so the driver is told to collect the up-sell too.
        // `grandTotal >= primaryTotal` always, so the DB floor still holds.
        ...(order.finalTotal !== null ? { finalTotal: t.grandTotal } : {}),
      },
    });
  }

  /**
   * THE ONE PLACE A PRIMARY TOTAL (the order's COD) IS DECIDED FROM ITS LINES.
   *
   * Called after every primary add / quantity change / remove, inside the same
   * transaction, so the total can never describe a line that is no longer there
   * (swap product A for B and B used to inherit A's price) or stay 0 because a
   * different code path priced the picker than priced the line.
   *
   *   total = Σ over primary lines of (picker price × qty)
   *
   * where the price is `SellPriceService.resolvePrimary` — the SAME number the
   * picker shows (own / platform stored price, else the margin-profile auto
   * price; the merchant's PRIVATE profile on Services). Up-sell / cross-sell
   * lines are separate revenue and never enter this sum. Exceptions:
   *   • no primary line left → 0
   *   • ONE primary line with BOTH a selling and an up-sell price stored and
   *     qty > 1 → selling + (qty − 1) × up-sell (60/55 → 1:60, 2:115), the
   *     owner's rule — only when the order has no separate up-sell lines, which
   *     would otherwise count those units twice
   *   • any primary line the pricing cannot resolve → total left untouched
   * A number typed into the total by hand holds until the next line change.
   */
  private async repricePrimary(
    tx: Tx,
    order: { id: bigint; merchantKey: bigint },
  ): Promise<void> {
    const primaries = await tx.orderItem.findMany({
      where: { orderId: order.id, kind: 'primary' },
      select: { skuId: true, qty: true, unitCost: true, sku: { select: { countryId: true } } },
    });
    if (primaries.length === 0) {
      await tx.order.update({ where: { id: order.id }, data: { primaryTotal: new Prisma.Decimal(0) } });
      return;
    }
    const upSells = await tx.orderItem.count({ where: { orderId: order.id, kind: 'up_sell' } });

    let total = new Prisma.Decimal(0);
    for (const line of primaries) {
      const priced = await this.sellPrices.resolvePrimary(
        order.merchantKey,
        line.skuId,
        line.unitCost,
        line.sku.countryId,
      );
      if (!priced.offered) return;
      let lineTotal = priced.suggested.mul(line.qty);
      if (primaries.length === 1 && upSells === 0 && line.qty > 1) {
        const cfg = await tx.productSellPrice.findFirst({
          where: { merchantKey: order.merchantKey, skuId: line.skuId, active: true, deletedAt: null },
          select: { sellPrice: true, upSellPrice: true },
        });
        if (cfg?.sellPrice && cfg.upSellPrice) {
          lineTotal = cfg.sellPrice.add(cfg.upSellPrice.mul(line.qty - 1));
        }
      }
      total = total.add(lineTotal);
    }
    const rounded = total.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const { finalTotal } = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      select: { finalTotal: true },
    });
    await tx.order.update({
      where: { id: order.id },
      // Same floor as setPrimaryTotal: never leave final below the new total.
      data: {
        primaryTotal: rounded,
        ...(finalTotal?.lessThan(rounded) ? { finalTotal: rounded } : {}),
      },
    });
  }

  /**
   * Load the order and refuse immediately if its editor is shut.
   * Returns the merchant scope every new line must be stamped with.
   */
  private async openOrder(tx: Tx, orderId: bigint) {
    const { machine, status, atQs } = await lockOrder(tx, orderId);
    const lock = basketLock(machine, status, atQs);
    if (lock) throw AppException.validation(lock);
    const order = await tx.order.findFirst({
      where: { id: orderId, deletedAt: null },
      select: {
        id: true,
        merchantKey: true,
        countryId: true,
      },
    });
    if (!order) throw AppException.notFound('Order not found');
    return { ...order, status };
  }

  /**
   * A confirmed order already passed the "price is not 0" checkpoint, so an edit
   * made after it must not bring the price back to 0. Call after `recompute`.
   */
  private async assertStillPriced(
    tx: Tx,
    order: { id: bigint; status: OrderStatus },
  ): Promise<void> {
    if (order.status !== 'confirmed') return;
    const o = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      select: { finalTotal: true, grandTotal: true },
    });
    if ((o.finalTotal ?? o.grandTotal).lessThanOrEqualTo(0)) {
      throw AppException.validation(
        'A confirmed order cannot have a price of 0. Add the new product first.',
      );
    }
  }

  /**
   * Verify the SKU may be added, and answer with its cost basis.
   *
   * `traderPrice` is NULL on a seller-owned share (proof of stock held, not an
   * offer). Such a row has no cost basis, so it cannot be sold — refused here
   * rather than silently costed at zero, which would inflate every profit
   * figure on the order.
   */
  private async resolveSku(
    tx: Tx,
    skuId: bigint,
    merchantKey: bigint,
    countryId: number,
  ) {
    const sku = await tx.productSku.findFirst({
      where: { id: skuId, deletedAt: null, active: true },
      select: {
        id: true,
        productId: true,
        countryId: true,
        merchantKey: true,
        traderPrice: true,
        skuList: { select: { code: true } },
        isFreeGift: true,
        saleType: true,
      },
    });
    if (!sku) throw AppException.notFound('Product variant not found');

    // The composite FK enforces this too. Checked here so the operator gets a
    // sentence instead of a foreign-key error.
    if (sku.merchantKey !== merchantKey) {
      throw AppException.forbidden(
        'That product belongs to a different stock pool and cannot be added to this order',
      );
    }
    // One order is one country — that is what makes a single delivery fee
    // correct. A line from another country would silently break that.
    if (sku.countryId !== countryId) {
      throw AppException.validation(
        'That product is not sold in this order’s country',
      );
    }
    if (sku.saleType === 'dropshipping' && sku.traderPrice === null) {
      throw AppException.validation(
        'That variant has no price set and cannot be sold',
      );
    }
    return sku;
  }

  /**
   * MAY THIS OPERATOR TYPE A PRICE, AND IS THAT PRICE LEGAL? (035)
   *
   * ═════════════════════════════════════════════════════════════════════════
   * ▲ SERVICES ORDERS ARE NOT REPRICEABLE FROM THE ORDER PAGE
   * ═════════════════════════════════════════════════════════════════════════
   * On wholesale the merchant owns the stock, so he owns the number. He set it
   * per SKU in his own pricing, and an agent typing over it is the platform
   * discounting goods it does not own — with the merchant's wallet absorbing
   * the difference and nothing on the order saying who decided it. Refused, not
   * clamped: a silently corrected price is worse than an error, because the
   * agent goes on believing the figure he read to the customer is the one that
   * was stored.
   *
   * On drop-shipping the stock is ours and the margin is ours to give away, so
   * an override is allowed — but never below `trader_price + merchant profit +
   * system fee`. That floor is the whole reason those amounts exist: below it
   * the line does not pay for the work of shipping the extra piece, and an
   * order that loses money on its own up-sell is a bug the agent cannot see.
   *
   * An unconfigured country has no floor, and "no floor" is not "any price" —
   * it is refused, and names what to fix.
   */
  private async vetOverride(
    raw: string,
    merchantKey: bigint,
    countryId: number,
    traderPrice: Prisma.Decimal,
  ): Promise<Prisma.Decimal> {
    if (merchantKey !== 0n) {
      throw AppException.validation(
        'A Services line is priced by the merchant and cannot be repriced here',
      );
    }

    let value: Prisma.Decimal;
    try {
      value = new Prisma.Decimal(raw);
    } catch {
      throw AppException.validation('Price is not a number');
    }
    if (!value.isFinite() || value.isNegative()) {
      throw AppException.validation('Price cannot be negative');
    }
    value = value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    const { floor } = await this.sellRules.bounds(countryId, traderPrice);
    if (floor === null) {
      throw AppException.validation(
        'This country has no pricing amounts configured, so a price cannot be checked',
      );
    }
    if (value.lessThan(floor)) {
      throw AppException.validation(
        `Price cannot be below ${floor.toFixed(2)}`,
      );
    }
    return value;
  }

  async addItem(input: AddItemInput, actorId: bigint) {
    const actorLabel = await this.actorLabels.labelFor(actorId);
    await this.db.$transaction(async (tx) => {
      const order = await this.openOrder(tx, input.orderId);
      const sku = await this.resolveSku(
        tx,
        input.skuId,
        order.merchantKey,
        order.countryId,
      );
      const traderPrice = sku.traderPrice ?? new Prisma.Decimal(0);

      if (input.qty <= 0) {
        throw AppException.validation('Quantity must be at least 1');
      }

      // ── Eligibility, per kind ────────────────────────────────────────────
      if (input.kind === 'up_sell') {
        const isOnOrder = await tx.orderItem.findFirst({
          where: { orderId: order.id, skuId: sku.id, kind: 'primary' },
          select: { id: true },
        });
        if (!isOnOrder) {
          throw AppException.validation(
            'An up-sell adds units of a product already on the order',
          );
        }
      }

      // Cross-sell is a SKU→SKU edge (036): this add is legal iff SOME primary
      // line's SKU on the order cross-sells `sku.id`, in the order's pool. The
      // edge that proves it also carries the price — kept here so the price
      // block below reads it instead of asking again.
      let crossSellPrice: Prisma.Decimal | null = null;
      if (input.kind === 'cross_sell') {
        const primarySkuIds = (
          await tx.orderItem.findMany({
            where: { orderId: order.id, kind: 'primary' },
            select: { skuId: true },
            distinct: ['skuId'],
          })
        ).map((r) => r.skuId);
        const edge = primarySkuIds.length
          ? await tx.skuCrossSell.findFirst({
              where: {
                merchantKey: order.merchantKey,
                targetSkuId: sku.id,
                sourceSkuId: { in: primarySkuIds },
                active: true,
                deletedAt: null,
              },
              select: { unitPrice: true },
            })
          : null;
        if (edge) {
          crossSellPrice = edge.unitPrice;
        } else {
          // 116 OPENED mode: ANY primary line whose SKU is `opened` offers every
          // priced SKU of the same pool + country (resolveSku already scoped
          // `sku` to this order's pool and country). The price is the target's
          // up-sell number; a target that resolves none is NOT offered.
          const opened = primarySkuIds.length
            ? await tx.productSku.findFirst({
                where: {
                  id: { in: primarySkuIds },
                  crossSellMode: 'opened',
                  merchantKey: order.merchantKey,
                  countryId: order.countryId,
                },
                select: { id: true },
              })
            : null;
          const openedPrice = opened
            ? await this.sellPrices.openedPrice(
                order.merchantKey,
                sku.id,
                traderPrice,
                sku.countryId,
              )
            : null;
          if (!openedPrice) {
            throw AppException.validation(
              'That variant is not offered as a cross-sell for anything on this order',
            );
          }
          crossSellPrice = openedPrice;
        }
      }

      if (input.kind === 'free_gift') {
        // Only a Free ON variant can be gifted.
        if (!sku.isFreeGift) {
          throw AppException.validation(
            'That product is not available as a free gift',
          );
        }

        // The old product-level gift pool no longer counts.
        // if (!sku.isFreeGift) {
          // const gift = await tx.productLink.findFirst({
            // where: {
              // type: 'free_gift',
              // active: true,
              // deletedAt: null,
              // sourceProductId: null, // the global pool
              // targetProductId: sku.productId,
            // },
            // select: { id: true },
          // });
          // if (!gift) {
            // throw AppException.validation(
              // 'That product is not available as a free gift',
            // );
          // }
        // }

        // Gift limit switched off (owner's call): any user, any quantity.
        // // Ratio (044): 2 up-sell UNITS earn 1 free-gift unit — enforced here,
        // // not just hidden on the button. See free-gift-ratio.ts.
        // const grouped = await tx.orderItem.groupBy({
          // by: ['kind'],
          // where: { orderId: order.id, kind: { in: ['up_sell', 'free_gift'] } },
          // _sum: { qty: true },
        // });
        // const sumOf = (k: Kind): number =>
          // grouped.find((g) => g.kind === k)?._sum.qty ?? 0;
        // const ratioErr = giftRatioError(
          // sumOf('up_sell'),
          // sumOf('free_gift') + input.qty,
        // );
        // if (ratioErr) throw AppException.validation(ratioErr);
      }

      // ── Price ────────────────────────────────────────────────────────────
      //
      // Drop-shipping: the configured platform price, else `trader_price + the
      //                country's auto-uplift`. An operator MAY override it,
      //                down to the floor and no lower.
      // Wholesale:     the merchant's own manual price, or NOT OFFERED — and
      //                "not offered" is refused here rather than filled in from
      //                our margin rules, which would invent a price for goods
      //                that are not ours. An operator may NOT override it: on
      //                Services the merchant owns the stock and therefore owns
      //                the number, and an agent talking it down is the platform
      //                discounting somebody else's goods.
      let unitPrice: Prisma.Decimal | null;
      // `rate_bp` snapshots "derived by a percentage rule". Nothing derives a
      // price by percentage any more (035 replaced the 40% with flat amounts),
      // so every line written from here on records 0 — set outright. Stamping a
      // rate would claim we computed one, and we did not.
      const rateBp = 0;
      const override =
        input.unitPrice != null && input.unitPrice !== '' ? input.unitPrice : null;
      if (
        override !== null &&
        (input.kind === 'up_sell' || input.kind === 'cross_sell') &&
        !input.canEditPrice
      ) {
        throw AppException.forbidden(
          'You are not allowed to change the up-sell / cross-sell price',
        );
      }

      if (input.kind === 'primary') {
        // NULL by contract — ck_items_price refuses anything else.
        unitPrice = null;
      } else if (input.kind === 'free_gift') {
        unitPrice = new Prisma.Decimal(0);
      } else if (input.kind === 'cross_sell') {
        // Default: the edge price (036) or the OPENED price (116). A caller with
        // `orders.sellPrice.edit` may override it, floored exactly like up-sell.
        unitPrice =
          override !== null
            ? await this.vetOverride(
                override,
                order.merchantKey,
                sku.countryId,
                traderPrice,
              )
            : crossSellPrice;
      } else if (override !== null) {
        unitPrice = await this.vetOverride(
          override,
          order.merchantKey,
          sku.countryId,
          traderPrice,
        );
      } else {
        // up_sell
        const priced = await this.sellPrices.resolve(
          order.merchantKey,
          sku.id,
          'up_sell',
          traderPrice,
          sku.countryId,
        );
        if (!priced.offered) {
          throw AppException.validation(
            priced.reason === 'no_country_rule'
              ? 'This country has no pricing amounts configured, so that line cannot be priced'
              : 'This account has no up-sell price set for that variant',
          );
        }
        unitPrice = priced.unitPrice;
      }

      const lineTotal = unitPrice
        ? unitPrice.mul(new Prisma.Decimal(input.qty))
        : new Prisma.Decimal(0);

      // `uq_items_line (order_id, sku_id, kind)` — adding four more units is an
      // UPDATE of the existing row, never a second one, or the grouped total
      // the agent quotes down the phone depends on row order.
      await tx.orderItem.upsert({
        where: {
          orderId_skuId_kind: {
            orderId: order.id,
            skuId: sku.id,
            kind: input.kind,
          },
        },
        create: {
          orderId: order.id,
          skuId: sku.id,
          productId: sku.productId,
          kind: input.kind,
          merchantKey: order.merchantKey,
          qty: input.qty,
          unitCost: traderPrice,
          unitPrice,
          rateBp,
          lineTotal,
        },
        update: {
          qty: { increment: input.qty },
          // unitCost is NOT refreshed: the snapshot belongs to when the line
          // was created, and re-reading trader_price here would reprice history
          // every time somebody added a unit.
        },
      });

      // The order's COD follows its primary line — see `repricePrimary`, the ONE
      // place a primary total is decided (add, quantity change and remove all
      // call it).
      if (input.kind === 'primary') {
        await this.repricePrimary(tx, order);
      }

      await this.recompute(tx, order.id);
      await this.assertStillPriced(tx, order);

      this.activity.record({
        action: 'order.items_changed',
        entityType: 'order',
        entityId: order.id,
        entityLabel: String(order.id),
        summary: `Added ${input.qty} × ${sku.skuList.code} as ${input.kind}`,
        actorId,
        actorLabel,
      });
    });

    await this.cache.del(orderCacheKey(input.orderId), orderFinKey(input.orderId));

    await bumpOrderViews(this.cache);

    await this.cache.bumpVersion(REPORTS_CACHE_NS);

    await this.cache.bumpVersion(INSIGHTS_CACHE_NS);

    await this.cache.bumpVersion(AGENT_PERF_CACHE_NS);
    // Lines moved grand_total / costs — keep the money rollup in step.
    this.rollup.touch([input.orderId]);

    await this.cache.bumpVersion(WALLET_LIST_NS);
  }

  /** Change a line's quantity or price. Same editor gate. */
  async updateItem(
    itemId: bigint,
    patch: {
      qty?: number | null;
      unitPrice?: string | null;
      canEditPrice?: boolean;
    },
    actorId: bigint,
  ) {
    const actorLabel = await this.actorLabels.labelFor(actorId);
    let orderId!: bigint;
    await this.db.$transaction(async (tx) => {
      const item = await tx.orderItem.findUnique({
        where: { id: itemId },
        select: {
          id: true,
          orderId: true,
          kind: true,
          skuId: true,
          qty: true,
          unitPrice: true,
          // The cost basis and country the floor is checked against. Read from
          // the LINE's own snapshot, not from the SKU as it stands today: the
          // price the operator is editing was quoted against this cost, and
          // re-deriving the floor from a since-changed trader price would
          // refuse a number that was legal when it was agreed.
          unitCost: true,
          sku: { select: { countryId: true } },
        },
      });
      if (!item) throw AppException.notFound('Order line not found');
      orderId = item.orderId;
      const order = await this.openOrder(tx, item.orderId);

      const qty = patch.qty ?? item.qty;
      if (qty <= 0) throw AppException.validation('Quantity must be at least 1');

      // Gift limit switched off (owner's call): any user, any quantity.
      // // Ratio (044): raising a free-gift line still has to stay within
      // // floor(upSellUnits / 2) across the whole order. Same rule as addItem.
      // if (item.kind === 'free_gift' && qty > item.qty) {
        // const grouped = await tx.orderItem.groupBy({
          // by: ['kind'],
          // where: {
            // orderId: item.orderId,
            // kind: { in: ['up_sell', 'free_gift'] },
          // },
          // _sum: { qty: true },
        // });
        // const sumOf = (k: Kind): number =>
          // grouped.find((g) => g.kind === k)?._sum.qty ?? 0;
        // const ratioErr = giftRatioError(
          // sumOf('up_sell'),
          // sumOf('free_gift') - item.qty + qty,
        // );
        // if (ratioErr) throw AppException.validation(ratioErr);
      // }

      let unitPrice = item.unitPrice;
      if (patch.unitPrice != null && patch.unitPrice !== '') {
        if (item.kind === 'primary') {
          throw AppException.validation(
            'Primary lines are not priced individually — edit the order total instead',
          );
        }
        if (item.kind === 'free_gift') {
          throw AppException.validation('A free gift is free');
        }
        if (!patch.canEditPrice) {
          throw AppException.forbidden(
            'You are not allowed to change the up-sell / cross-sell price',
          );
        }
        // Same gate as `addItem` — a Services line stays the merchant's number,
        // and a drop-shipping one may not go under the floor. Editing an
        // existing line is the same act as creating one at that price, and two
        // different answers here is exactly how the rule gets walked around.
        unitPrice = await this.vetOverride(
          patch.unitPrice,
          order.merchantKey,
          item.sku.countryId,
          item.unitCost,
        );
      }

      await tx.orderItem.update({
        where: { id: itemId },
        data: {
          qty,
          unitPrice,
          lineTotal: unitPrice
            ? unitPrice.mul(new Prisma.Decimal(qty))
            : new Prisma.Decimal(0),
        },
      });
      // Changing the PRIMARY quantity re-prices the order total — same function
      // as adding or removing a line.
      if (item.kind === 'primary' && qty !== item.qty) {
        await this.repricePrimary(tx, order);
      }
      await this.recompute(tx, item.orderId);
      await this.assertStillPriced(tx, order);

      this.activity.record({
        action: 'order.items_changed',
        entityType: 'order',
        entityId: order.id,
        entityLabel: String(order.id),
        summary: `Line ${itemId} updated (qty ${item.qty} → ${qty})`,
        actorId,
        actorLabel,
      });
    });

    await this.cache.del(orderCacheKey(orderId), orderFinKey(orderId));

    await bumpOrderViews(this.cache);

    await this.cache.bumpVersion(REPORTS_CACHE_NS);

    await this.cache.bumpVersion(INSIGHTS_CACHE_NS);

    await this.cache.bumpVersion(AGENT_PERF_CACHE_NS);
    // Lines moved grand_total / costs — keep the money rollup in step.
    this.rollup.touch([orderId]);

    await this.cache.bumpVersion(WALLET_LIST_NS);
  }

  async removeItem(itemId: bigint, actorId: bigint) {
    const actorLabel = await this.actorLabels.labelFor(actorId);
    let orderId!: bigint;
    await this.db.$transaction(async (tx) => {
      const item = await tx.orderItem.findUnique({
        where: { id: itemId },
        select: { id: true, orderId: true, kind: true, skuId: true },
      });
      if (!item) throw AppException.notFound('Order line not found');
      orderId = item.orderId;
      const order = await this.openOrder(tx, item.orderId);

      // Removing a primary line orphans any up-sell of the same SKU: an up-sell
      // is "more units of a product on the order", and with the primary gone it
      // is not that any more. Taken with it, in the same transaction.
      if (item.kind === 'primary') {
        await tx.orderItem.deleteMany({
          where: { orderId: item.orderId, skuId: item.skuId, kind: 'up_sell' },
        });
      }
      await tx.orderItem.delete({ where: { id: itemId } });
      // The total belonged to the line that just left: re-price (or zero it).
      if (item.kind === 'primary') await this.repricePrimary(tx, order);
      await this.recompute(tx, item.orderId);
      await this.assertStillPriced(tx, order);

      this.activity.record({
        action: 'order.items_changed',
        entityType: 'order',
        entityId: order.id,
        entityLabel: String(order.id),
        summary: `Removed ${item.kind} line ${itemId}`,
        actorId,
        actorLabel,
      });
    });

    await this.cache.del(orderCacheKey(orderId), orderFinKey(orderId));

    await bumpOrderViews(this.cache);

    await this.cache.bumpVersion(REPORTS_CACHE_NS);

    await this.cache.bumpVersion(INSIGHTS_CACHE_NS);

    await this.cache.bumpVersion(AGENT_PERF_CACHE_NS);
    // Lines moved grand_total / costs — keep the money rollup in step.
    this.rollup.touch([orderId]);

    await this.cache.bumpVersion(WALLET_LIST_NS);
  }

  /**
   * Edit the declared order total. Permission-gated separately
   * (`orders.primaryTotal.edit`) because it is the marketer's own number and
   * changing it moves his profit directly.
   */
  async setPrimaryTotal(
    orderId: bigint,
    total: string,
    actorId: bigint,
  ): Promise<void> {
    const actorLabel = await this.actorLabels.labelFor(actorId);
    await this.db.$transaction(async (tx) => {
      const order = await this.openOrder(tx, orderId);
      const value = new Prisma.Decimal(total);
      if (value.isNegative()) {
        throw AppException.validation('Order total cannot be negative');
      }

      // 043 — per-piece floor. On a drop-shipping order with exactly one primary
      // product line, the declared total IS `perPiece × qty`, and the per-piece
      // price may not fall below `cost + operation` — the same floor the picker
      // seed and the line-edit price field enforce. The cost basis is the
      // LINE's own `unitCost` snapshot, not the SKU as it stands today: the
      // number being saved was quoted against that cost, and re-deriving the
      // floor from a since-changed trader price would refuse a figure that was
      // legal when it was agreed. Multi-primary and Services orders have no
      // per-piece meaning here and keep the non-negative check only.
      if (order.merchantKey === 0n) {
        const primaries = await tx.orderItem.findMany({
          where: { orderId, kind: 'primary' },
          select: { qty: true, unitCost: true },
        });
        if (primaries.length === 1 && primaries[0].qty > 0) {
          const { floor } = await this.sellRules.primaryBounds(
            order.countryId,
            primaries[0].unitCost,
          );
          if (floor !== null) {
            const minTotal = floor
              .mul(primaries[0].qty)
              .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
            if (value.lessThan(minTotal)) {
              throw AppException.validation(
                `Order total cannot be below ${minTotal.toFixed(2)} — ` +
                  `${floor.toFixed(2)} (product cost + operation) per piece × ${primaries[0].qty}`,
              );
            }
          }
        }
      }

      const before = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        select: { primaryTotal: true, finalTotal: true },
      });
      await tx.order.update({
        where: { id: orderId },
        // ck_orders_final_floor is checked per statement: a saved final price
        // below the new total must rise in this same write. recompute() then
        // re-bases it on primary + lift.
        data: {
          primaryTotal: value,
          ...(before.finalTotal?.lessThan(value) ? { finalTotal: value } : {}),
        },
      });
      // The lift (possibly set through the Final price) stays; the final price
      // follows as primary + lift.
      await this.recompute(tx, orderId, true);
      await this.assertStillPriced(tx, order);

      this.activity.record({
        action: 'order.items_changed',
        entityType: 'order',
        entityId: order.id,
        entityLabel: String(order.id),
        summary: `Order total set to ${value.toFixed(2)}`,
        diff: { primaryTotal: [before.primaryTotal.toFixed(2), value.toFixed(2)] },
        actorId,
        actorLabel,
      });
    });

    await this.cache.del(orderCacheKey(orderId), orderFinKey(orderId));

    await bumpOrderViews(this.cache);

    await this.cache.bumpVersion(REPORTS_CACHE_NS);

    await this.cache.bumpVersion(INSIGHTS_CACHE_NS);

    await this.cache.bumpVersion(AGENT_PERF_CACHE_NS);
    // Lines moved grand_total / costs — keep the money rollup in step.
    this.rollup.touch([orderId]);

    await this.cache.bumpVersion(WALLET_LIST_NS);
  }

  /**
   * Edit the FINAL price — what the customer hands the driver.
   *
   * ▲ This is not `grandTotal` and it must never become it. `grandTotal` is
   * DERIVED from the lines (primary + lift) and is what settlement reads;
   * `finalTotal` is an override for the collected amount — rounding to a note
   * the driver can make change for, a goodwill discount agreed on the call, a
   * surcharge. Letting an operator's rounding move a marketer's wallet would
   * produce a payout nobody can reconcile against the lines that earned it.
   *
   * Editable LATER than the product lines, on purpose: the amount to collect is
   * still negotiable after confirmation, right up until the order closes. The
   * lines are not, because they are the basis of a stock movement.
   *
   * The floor (>= primaryTotal) is also a CHECK constraint
   * (ck_orders_final_floor) — this check exists to turn it into a sentence.
   */
  async setFinalTotal(
    orderId: bigint,
    total: string | null,
    actorId: bigint,
  ): Promise<void> {
    const actorLabel = await this.actorLabels.labelFor(actorId);
    await this.db.$transaction((tx) =>
      this.applyFinalTotal(tx, orderId, total, actorId, actorLabel),
    );
    await this.afterFinalTotalChange(orderId);
  }

  /**
   * The body of {@link setFinalTotal}, runnable inside a CALLER's transaction —
   * the final-price REQUEST approval (FinalPriceRequestsService) applies the
   * price through this exact method, in the same transaction that flips the
   * request to approved, so a direct edit and an approved request can never
   * follow different rules. Call {@link afterFinalTotalChange} once committed.
   */
  async applyFinalTotal(
    tx: Prisma.TransactionClient,
    orderId: bigint,
    total: string | null,
    actorId: bigint,
    actorLabel: string | null,
  ): Promise<void> {
    {
      await this.assertFinalPriceOpen(tx, orderId);
      const order = await tx.order.findFirst({
        where: { id: orderId, deletedAt: null },
        select: {
          id: true,
          primaryTotal: true,
          grandTotal: true,
          finalTotal: true,
          liftTotal: true,
          status: true,
        },
      });
      if (!order) throw AppException.notFound('Order not found');

      let value: Prisma.Decimal | null = null;
      if (total !== null && total.trim() !== '') {
        value = new Prisma.Decimal(total);
        if (value.isNegative()) {
          throw AppException.validation('Final price cannot be negative');
        }
        if (value.lessThan(order.primaryTotal)) {
          throw AppException.validation(
            `The final price cannot be below the order total (${order.primaryTotal.toFixed(2)})`,
          );
        }
      }

      // The final price is the order value for every order type (see
      // applyFinalPrice): lift follows it, so dashboard, reports and wallet
      // all agree with what the driver collects.
      await tx.order.update({
        where: { id: orderId },
        data: {
          finalTotal: value,
          ...(value !== null
            ? { liftTotal: value.sub(order.primaryTotal), grandTotal: value }
            : {}),
        },
      });
      // Final price cleared: the lift goes back to what the lines say.
      if (value === null) await this.recompute(tx, orderId);

      this.activity.record({
        action: 'order.final_total_changed',
        entityType: 'order',
        entityId: order.id,
        entityLabel: String(order.id),
        summary:
          value === null
            ? 'Final price cleared — the customer pays the order total'
            : `Final price set to ${value.toFixed(2)}`,
        diff: {
          finalTotal: [
            order.finalTotal ? order.finalTotal.toFixed(2) : null,
            value ? value.toFixed(2) : null,
          ],
        },
        actorId,
        actorLabel,
      });
    }
  }

  /**
   * Lock the order and refuse a final-price change (direct or requested) when
   * its price is locked.
   */
  async assertFinalPriceOpen(
    tx: Prisma.TransactionClient,
    orderId: bigint,
  ): Promise<void> {
    const o = await lockOrder(tx, orderId);
    const lock = finalPriceLock(o.machine, o.status, o.atQs);
    if (lock) throw AppException.validation(lock);
  }

  /** Cache + rollup fan-out after a final-price change has COMMITTED. */
  async afterFinalTotalChange(orderId: bigint): Promise<void> {
    await this.cache.del(orderCacheKey(orderId), orderFinKey(orderId));

    await bumpOrderViews(this.cache);

    await this.cache.bumpVersion(REPORTS_CACHE_NS);

    await this.cache.bumpVersion(INSIGHTS_CACHE_NS);

    await this.cache.bumpVersion(AGENT_PERF_CACHE_NS);
    // Lines moved grand_total / costs — keep the money rollup in step.
    this.rollup.touch([orderId]);

    await this.cache.bumpVersion(WALLET_LIST_NS);
  }

  /**
   * Cross-sell picker (legacy shape): the target PRODUCTS reachable from the
   * primary line SKUs already on the order, via `sku_cross_sells` (036). The
   * main picker is `OrderPickerService.search`; this stays for the thin
   * `orderCrossSellOptions` query.
   */
  async crossSellOptions(orderId: bigint) {
    const order = await this.db.order.findFirst({
      where: { id: orderId, deletedAt: null },
      select: { merchantKey: true },
    });
    if (!order) return [];
    const primarySkuIds = (
      await this.db.orderItem.findMany({
        where: { orderId, kind: 'primary' },
        select: { skuId: true },
        distinct: ['skuId'],
      })
    ).map((r) => r.skuId);
    if (primarySkuIds.length === 0) return [];

    const edges = await this.db.skuCrossSell.findMany({
      where: {
        merchantKey: order.merchantKey,
        sourceSkuId: { in: primarySkuIds },
        active: true,
        deletedAt: null,
      },
      select: { targetSkuId: true },
    });
    if (edges.length === 0) return [];

    const targets = await this.db.productSku.findMany({
      where: { id: { in: edges.map((e) => e.targetSkuId) } },
      select: {
        productId: true,
        products: { select: { id: true, titleEn: true, slug: true } },
      },
      distinct: ['productId'],
    });
    return targets.map((s) => ({
      targetProductId: s.productId,
      target: s.products,
    }));
  }

  /** Free-gift picker: the global pool. */
  async freeGiftOptions() {
    return this.db.productLink.findMany({
      where: {
        type: 'free_gift',
        active: true,
        deletedAt: null,
        sourceProductId: null,
      },
      orderBy: { sortOrder: 'asc' },
      select: {
        targetProductId: true,
        target: { select: { id: true, titleEn: true, slug: true } },
      },
    });
  }
}
