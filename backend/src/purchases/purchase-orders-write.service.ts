import { Injectable } from '@nestjs/common';
import { ActivityService } from '../activity/activity.service';
import { liveRates } from '../common/db/live-rates';
import { withDeadlockRetry } from '../common/db/retry-transaction';
import { AppException } from '../common/errors/app.exception';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import {
  Prisma,
  type PurchaseOrder,
  type PurchaseOrderItem,
  type PurchaseOrderStatus,
} from '../prisma/catalog/generated';
import { InHouseMerchantsService } from '../settings/in-house-merchants.service';
import {
  APPROVED,
  kindOf,
  PurchaseProductsService,
  variantText,
} from './purchase-products.service';
import {
  assertEditable,
  assertOpen,
  assertWorth,
  isLocked,
  lockOrder,
  log,
  recalc,
  type LogData,
  type TotalsChoice,
  type Tx,
} from './purchase-order-core';
import { PurchaseStockMoves, type StockEvent } from './purchase-stock-moves';
import { PurchaseContacts, type ContactHider } from './purchase-contacts';
import { HIDDEN, PurchaseAccess, type PurchaseCaps } from './purchases.access';
import {
  crossRate,
  DEFAULT_CURRENCY,
  isCounted,
  nextStatuses,
  orderOwed,
  orderRef,
  orderTotals,
} from './purchases.calc';
import type {
  CreatePurchaseOrderInput,
  PurchaseLineInput,
  PurchaseOrderInfoInput,
  PurchaseResetType,
  SavePurchaseItemInput,
  SetPurchaseTotalsInput,
  UpdatePurchaseOrderInput,
} from './purchases.inputs';

const D = Prisma.Decimal;
const MAX_LINES = 300;
/** Payments a reset took away are not shown anywhere again. */
export const RESET_REASON = 'Reset';

const day = (v: string | null | undefined): Date | null | undefined =>
  v === undefined ? undefined : v === null ? null : new Date(`${v}T00:00:00Z`);
const SKU_SELECT = {
  id: true,
  productId: true,
  skuListId: true,
  saleType: true,
  merchantId: true,
  varietyJson: true,
  skuList: { select: { code: true } },
  country: { select: { code: true } },
  products: { select: { titleEn: true, thumbnail: true } },
} satisfies Prisma.ProductSkuSelect;
type PickedSku = Prisma.ProductSkuGetPayload<{ select: typeof SKU_SELECT }>;

const text = (d: Date | null): string | null =>
  d?.toISOString().slice(0, 10) ?? null;

@Injectable()
export class PurchaseOrdersWriteService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly activity: ActivityService,
    private readonly products: PurchaseProductsService,
    private readonly inHouse: InHouseMerchantsService,
    private readonly moves: PurchaseStockMoves,
    private readonly contacts: PurchaseContacts,
    private readonly access: PurchaseAccess,
  ) {}

  /**
   * Run one order write, then refresh the section and leave an audit line. Units
   * the write moved go into `events`: their history is written after the commit.
   */
  async write<T>(
    label: string,
    orderId: bigint | null,
    actorId: bigint,
    fn: (tx: Tx, events: StockEvent[]) => Promise<T>,
  ): Promise<T> {
    let events: StockEvent[] = [];
    const out = await withDeadlockRetry(() => {
      events = [];
      return this.db.$transaction((tx) => fn(tx, events), { timeout: 20_000 });
    }, `purchase ${label}`).catch(async (e: unknown) => {
      throw await this.withoutAmounts(e, actorId);
    });
    await this.moves.afterCommit(events, actorId);
    if (orderId !== null) this.audit(orderId, label, actorId);
    return out;
  }

  /** "12.50 SAR is already paid…" tells a hidden number, so it reads ****** SAR. */
  private async withoutAmounts(e: unknown, actorId: bigint): Promise<unknown> {
    const amount = /\d+\.\d{2}(?= [A-Z]{3}\b)/g;
    if (!(e instanceof AppException) || e.message.search(amount) < 0) return e;
    const caps = await this.access.caps(actorId);
    return caps.costs && caps.payments
      ? e
      : new AppException(e.code, e.message.replace(amount, HIDDEN), e.details);
  }

  audit(orderId: bigint, what: string, actorId: bigint): void {
    this.activity.record({
      action: 'purchase.order_changed',
      entityType: 'purchase-order',
      entityId: orderId,
      entityLabel: orderRef(orderId),
      summary: `${orderRef(orderId)}: ${what}`,
      actorId,
    });
  }

  // ── Header ────────────────────────────────────────────────────────────────

  async create(
    input: CreatePurchaseOrderInput,
    actorId: bigint,
  ): Promise<bigint> {
    const before = await this.alreadyCreated(input.idemKey, actorId);
    if (before) return before;
    await this.checkCountries(input);
    const lines = await this.prepareLines(input.items ?? []);
    const create = async (tx: Tx): Promise<bigint> => {
      const supplier = input.supplierId
        ? await this.lockSupplier(tx, input.supplierId)
        : null;
      const currencyCode =
        input.currencyCode ?? supplier?.currencyCode ?? DEFAULT_CURRENCY;
      const order = await tx.purchaseOrder.create({
        data: {
          ...PurchaseOrdersWriteService.info(input),
          supplierId: supplier?.id ?? null,
          currencyCode,
          exchangeRate: await this.rate(currencyCode),
          statusBy: actorId,
          idemKey: input.idemKey,
          createdBy: actorId,
        },
        select: { id: true },
      });
      await log(
        tx,
        order.id,
        'created',
        { supplier: supplier?.name ?? null },
        actorId,
      );
      if (lines) await this.addLines(tx, order.id, lines, actorId);
      return order.id;
    };
    try {
      const id = await this.write('created', null, actorId, create);
      this.audit(id, 'created', actorId);
      return id;
    } catch (e) {
      // A double click: the other request won between the look and the insert.
      const twin =
        (e as { code?: unknown }).code === 'P2002'
          ? await this.alreadyCreated(input.idemKey, actorId)
          : null;
      if (twin) return twin;
      throw e;
    }
  }

  /** Everything a new order's lines need, read before the transaction opens. */
  private async prepareLines(items: PurchaseLineInput[]) {
    if (items.length === 0) return null;
    const [skus, inHouse, rates] = await Promise.all([
      this.db.productSku.findMany({
        where: {
          id: { in: items.map((i) => BigInt(i.skuId)) },
          deletedAt: null,
          ownerKey: 0,
          products: APPROVED,
        },
        select: SKU_SELECT,
      }),
      this.inHouse.ids(),
      liveRates(this.db),
    ]);
    const byId = new Map(skus.map((s) => [String(s.id), s]));
    const owners = await this.products.owners(skus.map((s) => s.merchantId));
    const picked = items.map((input) => {
      const sku = byId.get(input.skuId);
      if (!sku) {
        throw AppException.validation(
          'This SKU can no longer be used. Pick another one.',
        );
      }
      return { input, sku };
    });
    return { picked, inHouse, rates, owners };
  }

  private async addLines(
    tx: Tx,
    orderId: bigint,
    lines: NonNullable<
      Awaited<ReturnType<PurchaseOrdersWriteService['prepareLines']>>
    >,
    actorId: bigint,
  ): Promise<void> {
    const order = await tx.purchaseOrder.findUniqueOrThrow({
      where: { id: orderId },
    });
    const rate = (currency: string): Prisma.Decimal =>
      this.rateOn(order, [], lines.rates, currency);
    for (const { input, sku } of lines.picked) {
      await tx.purchaseOrderItem.create({
        data: {
          orderId,
          ...PurchaseOrdersWriteService.skuData(
            sku,
            lines.inHouse,
            lines.owners,
          ),
          qty: input.qty,
          buying: new D(input.buying),
          buyingCurrency: input.buyingCurrency,
          buyingRate: rate(input.buyingCurrency),
          taxPercent: new D(input.taxPercent),
          selling: new D(input.selling),
          sellingCurrency: input.sellingCurrency,
          sellingRate: rate(input.sellingCurrency),
        },
      });
      await log(
        tx,
        orderId,
        'item_added',
        {
          sku: sku.skuList.code,
          product: sku.products.titleEn,
          qty: input.qty,
          selling: new D(input.selling).toFixed(2),
          sellingCurrency: input.sellingCurrency,
          cost: {
            buying: new D(input.buying).toFixed(2),
            buyingCurrency: input.buyingCurrency,
            tax: input.taxPercent,
          },
        },
        actorId,
      );
    }
    await recalc(tx, orderId);
  }

  /** What a line copies from its SKU, so it reads the same after the SKU changes. */
  private static skuData(
    sku: PickedSku,
    inHouse: Parameters<typeof kindOf>[2],
    owners: ReadonlyMap<bigint, string>,
  ) {
    return {
      productId: sku.productId,
      skuId: sku.id,
      skuListId: sku.skuListId,
      productName: sku.products.titleEn.slice(0, 255),
      productImage: sku.products.thumbnail,
      skuCode: sku.skuList.code,
      skuVariant: variantText(sku.varietyJson),
      skuCountry: sku.country.code,
      skuKind: kindOf(sku.saleType, sku.merchantId, inHouse),
      skuOwner:
        sku.merchantId === null ? null : (owners.get(sku.merchantId) ?? null),
    };
  }

  /** The order an earlier try of the same request made, if any. */
  private async alreadyCreated(
    idemKey: string,
    actorId: bigint,
  ): Promise<bigint | null> {
    const row = await this.db.purchaseOrder.findUnique({
      where: { idemKey },
      select: { id: true, createdBy: true },
    });
    if (row && row.createdBy !== actorId)
      throw AppException.conflict('This request was already used.');
    return row?.id ?? null;
  }

  async update(
    input: UpdatePurchaseOrderInput,
    actorId: bigint,
    unlock = false,
  ): Promise<void> {
    const id = BigInt(input.id);
    // Only what changes is checked: a country archived since must not stop
    // someone from editing the note.
    const now = await this.db.purchaseOrder.findUnique({
      where: { id },
      select: { fromCountryId: true, toCountryId: true, supplierId: true },
    });
    await this.checkCountries({
      fromCountryId:
        input.fromCountryId === now?.fromCountryId ? null : input.fromCountryId,
      toCountryId:
        input.toCountryId === now?.toCountryId ? null : input.toCountryId,
    });
    const hide = await this.hiderFor(input.note, input.fromCity, input.codes);
    await this.write('edited', id, actorId, (tx) =>
      this.updateIn(
        tx,
        id,
        input,
        actorId,
        unlock,
        now?.supplierId ?? null,
        hide,
      ),
    );
  }

  private async updateIn(
    tx: Tx,
    id: bigint,
    typed: UpdatePurchaseOrderInput,
    actorId: bigint,
    unlock: boolean,
    supplierBefore: number | null,
    hide: ContactHider | null,
  ): Promise<void> {
    let input = typed;
    // The supplier first, then the order: `remove()` of a supplier waits for us.
    const supplier =
      input.supplierId && input.supplierId !== supplierBefore
        ? await this.lockSupplier(tx, input.supplierId)
        : null;
    const order = await lockOrder(tx, id);
    assertOpen(order);
    if (order.supplierId !== supplierBefore)
      throw AppException.conflict('This order changed meanwhile. Reload.');
    if (hide) {
      const codes = Array.isArray(order.codes) ? order.codes.map(String) : [];
      input = {
        ...typed,
        note: hide.restore(order.note, typed.note),
        fromCity: hide.restore(order.fromCity, typed.fromCity),
        codes: typed.codes && hide.restoreAll(codes, typed.codes),
      };
    }
    const newSupplier =
      input.supplierId !== undefined && input.supplierId !== order.supplierId;
    const currency = input.currencyCode ?? order.currencyCode;
    const newCurrency = currency !== order.currencyCode;

    // Both move money in the wallets, so they are locked with the totals.
    if (newSupplier || newCurrency) assertEditable(order, unlock, input.totals);
    if (newSupplier && order.paidTotal.gt(0)) {
      throw AppException.conflict(
        `${order.paidTotal.toFixed(2)} ${order.currencyCode} was already paid to this supplier. Remove the payments before changing the supplier.`,
        { rule: 'has_payments' },
      );
    }
    if (newSupplier && !input.supplierId && order.status !== 'pending') {
      throw AppException.validation('This order needs a supplier.');
    }
    const data: Prisma.PurchaseOrderUncheckedUpdateInput =
      PurchaseOrdersWriteService.info(input);
    if (newSupplier) data.supplierId = supplier?.id ?? null;
    await tx.purchaseOrder.update({ where: { id }, data });
    if (newCurrency) await this.reprice(tx, order, currency);

    const changes = PurchaseOrdersWriteService.changes(order, input);
    if (newSupplier) changes.supplier = supplier?.name ?? null;
    if (newCurrency) changes.currency = [order.currencyCode, currency];
    if (Object.keys(changes).length)
      await log(tx, id, 'edited', { changes }, actorId);
  }

  /**
   * New currency: everything already on the order is converted at one rate, the
   * typed totals and the payments too, so what is paid and what is left keep
   * their share. An item priced in the new currency goes back to exactly 1.
   */
  private async reprice(
    tx: Tx,
    order: PurchaseOrder,
    currency: string,
  ): Promise<void> {
    const to = await this.rate(currency);
    const by = to.div(order.exchangeRate);
    const money = (v: Prisma.Decimal): Prisma.Decimal =>
      v.mul(by).toDecimalPlaces(2, D.ROUND_HALF_UP);
    const items = await tx.purchaseOrderItem.findMany({
      where: { orderId: order.id },
    });
    const rate = (own: string, now: Prisma.Decimal): Prisma.Decimal =>
      own === currency
        ? new D(1)
        : now.mul(by).toDecimalPlaces(8, D.ROUND_HALF_UP);
    for (const i of items) {
      await tx.purchaseOrderItem.update({
        where: { id: i.id },
        data: {
          buyingRate: rate(i.buyingCurrency, i.buyingRate),
          sellingRate: rate(i.sellingCurrency, i.sellingRate),
        },
      });
    }
    const typed = (v: Prisma.Decimal | null): Prisma.Decimal | null =>
      v && money(v);
    const paid = await tx.purchasePayment.findMany({
      where: { orderId: order.id, kind: 'paid', voidedAt: null },
      orderBy: { id: 'asc' },
    });
    const next = {
      buyingTyped: typed(order.buyingTyped),
      sellingTyped: typed(order.sellingTyped),
      taxTyped: typed(order.taxTyped),
      deliveryFees: money(order.deliveryFees),
    };
    const worth = orderOwed(
      await this.totalsOf(tx, order.id, next, next.deliveryFees),
    );
    // Halalas of rounding must not turn a paid order into a debt, or the reverse.
    const wasPaid = order.paidTotal.gte(orderOwed(order));
    let sum = new D(0);
    for (const [n, p] of paid.entries()) {
      const rest = worth.sub(sum);
      const last = n === paid.length - 1;
      let amount = D.max(money(p.amount), new D('0.01'));
      if (last && (wasPaid || amount.gt(rest))) amount = rest;
      if (amount.lte(0))
        throw AppException.validation(
          `The payments of this order are too small to convert into ${currency}.`,
        );
      sum = sum.add(amount);
      await tx.purchasePayment.update({
        where: { id: p.id },
        data: { amount, currencyCode: currency },
      });
    }
    // Totals and payments in one statement: the table checks one against the other.
    const t = await this.totalsOf(tx, order.id, next, next.deliveryFees);
    await tx.purchaseOrder.update({
      where: { id: order.id },
      data: {
        ...next,
        currencyCode: currency,
        exchangeRate: to,
        buyingTotal: t.buyingTotal,
        taxTotal: t.taxTotal,
        paidTotal: sum,
      },
    });
    await recalc(tx, order.id);
  }

  private async totalsOf(
    tx: Tx,
    orderId: bigint,
    typed: {
      buyingTyped: Prisma.Decimal | null;
      sellingTyped: Prisma.Decimal | null;
      taxTyped: Prisma.Decimal | null;
    },
    deliveryFees: Prisma.Decimal,
  ): Promise<{
    buyingTotal: Prisma.Decimal;
    taxTotal: Prisma.Decimal;
    deliveryFees: Prisma.Decimal;
  }> {
    const t = orderTotals(
      await tx.purchaseOrderItem.findMany({ where: { orderId } }),
      {
        buying: typed.buyingTyped,
        selling: typed.sellingTyped,
        tax: typed.taxTyped,
      },
      deliveryFees,
    );
    return { buyingTotal: t.buying, taxTotal: t.tax, deliveryFees };
  }

  /**
   * Units of the order's currency per 1 of `currency`. One order has ONE rate
   * per currency: the one a product already froze, else today's against the
   * order's own frozen rate.
   */
  private rateOn(
    order: PurchaseOrder,
    items: readonly PurchaseOrderItem[],
    rates: Map<string, Prisma.Decimal>,
    currency: string,
  ): Prisma.Decimal {
    if (currency === order.currencyCode) return new D(1);
    for (const i of items) {
      if (i.buyingCurrency === currency) return i.buyingRate;
      if (i.sellingCurrency === currency) return i.sellingRate;
    }
    return crossRate(order.exchangeRate, this.need(rates, currency));
  }

  // ── Products ──────────────────────────────────────────────────────────────

  async saveItem(
    input: SavePurchaseItemInput,
    actorId: bigint,
    unlock = false,
  ): Promise<bigint> {
    const orderId = BigInt(input.orderId);
    const itemId = input.id ? BigInt(input.id) : null;
    const [sku, inHouse, rates] = await Promise.all([
      this.db.productSku.findFirst({
        where: {
          id: BigInt(input.skuId),
          deletedAt: null,
          ownerKey: 0,
          products: APPROVED,
        },
        select: SKU_SELECT,
      }),
      this.inHouse.ids(),
      liveRates(this.db),
    ]);
    const owners = await this.products.owners([sku?.merchantId ?? null]);

    return this.write(
      itemId ? 'product edited' : 'product added',
      orderId,
      actorId,
      async (tx, events) => {
        const order = await lockOrder(tx, orderId);
        assertEditable(order, unlock, input.totals);
        const items = await tx.purchaseOrderItem.findMany({
          where: { orderId },
        });
        const before = items.find((i) => i.id === itemId) ?? null;
        const others = items.filter((i) => i.id !== itemId);
        if (itemId && !before)
          throw AppException.notFound(
            'This product is no longer on the order.',
          );
        const sameSku = before?.skuId === BigInt(input.skuId);
        if (!sku && !sameSku) {
          throw AppException.validation(
            'This SKU can no longer be used. Pick another one.',
          );
        }
        if (before && !sameSku && before.receivedQty > 0) {
          throw AppException.conflict(
            'Units of this product were already received, so its SKU stays. Delete it and add the right one.',
          );
        }
        // A lower quantity or a corrected received number takes units back out.
        const received = Math.min(
          input.receivedQty ?? before?.receivedQty ?? 0,
          input.qty,
        );
        if (received > (before?.receivedQty ?? 0)) {
          throw AppException.validation(
            `${before?.receivedQty ?? 0} units were received. Use Receive goods to add more.`,
          );
        }
        if (before && received < before.receivedQty)
          await this.unreceive(tx, before, received, events, actorId);
        if (!before && items.length >= MAX_LINES) {
          throw AppException.validation(
            `An order takes up to ${MAX_LINES} products.`,
          );
        }

        const buying = new D(input.buying);
        const selling = new D(input.selling);
        const data = {
          ...(sku && !sameSku
            ? PurchaseOrdersWriteService.skuData(sku, inHouse, owners)
            : {}),
          qty: input.qty,
          buying,
          buyingCurrency: input.buyingCurrency,
          // Unchanged currency keeps its frozen rate: an old order never moves.
          buyingRate:
            before?.buyingCurrency === input.buyingCurrency
              ? before.buyingRate
              : this.rateOn(order, others, rates, input.buyingCurrency),
          taxPercent: new D(input.taxPercent),
          selling,
          sellingCurrency: input.sellingCurrency,
          sellingRate:
            before?.sellingCurrency === input.sellingCurrency
              ? before.sellingRate
              : this.rateOn(order, others, rates, input.sellingCurrency),
        };
        const id = before
          ? (
              await tx.purchaseOrderItem.update({
                where: { id: before.id },
                data,
              })
            ).id
          : (
              await tx.purchaseOrderItem.create({
                data: {
                  ...data,
                  orderId,
                } as Prisma.PurchaseOrderItemUncheckedCreateInput,
              })
            ).id;

        const pricesMoved =
          !before ||
          before.qty !== input.qty ||
          !before.buying.eq(buying) ||
          !before.selling.eq(selling) ||
          before.buyingCurrency !== input.buyingCurrency ||
          before.sellingCurrency !== input.sellingCurrency;
        const taxMoved = !!before && !before.taxPercent.eq(data.taxPercent);
        await this.retotal(
          tx,
          order,
          input.totals,
          pricesMoved ? 'all' : taxMoved ? 'tax' : 'none',
        );
        await log(
          tx,
          orderId,
          before ? 'item_edited' : 'item_added',
          {
            sku: sku?.skuList.code ?? before!.skuCode,
            product: sku?.products.titleEn ?? before!.productName,
            qty: before ? [before.qty, input.qty] : input.qty,
            selling: before
              ? [before.selling.toFixed(2), selling.toFixed(2)]
              : selling.toFixed(2),
            sellingCurrency: input.sellingCurrency,
            ...(before && received !== before.receivedQty
              ? { units: [before.receivedQty, received] }
              : {}),
            ...PurchaseOrdersWriteService.kept(order, input.totals),
            cost: {
              buying: before
                ? [before.buying.toFixed(2), buying.toFixed(2)]
                : buying.toFixed(2),
              buyingCurrency: input.buyingCurrency,
              tax: input.taxPercent,
            },
          },
          actorId,
        );
        return id;
      },
    );
  }

  async deleteItem(
    itemId: bigint,
    actorId: bigint,
    unlock = false,
    totals?: TotalsChoice | null,
  ): Promise<bigint> {
    const row = await this.db.purchaseOrderItem.findUnique({
      where: { id: itemId },
      select: { orderId: true },
    });
    if (!row)
      throw AppException.notFound('This product is no longer on the order.');
    const remove = async (tx: Tx, events: StockEvent[]): Promise<void> => {
      const order = await lockOrder(tx, row.orderId);
      assertEditable(order, unlock, totals);
      const item = await tx.purchaseOrderItem.findUnique({
        where: { id: itemId },
      });
      if (!item)
        throw AppException.notFound('This product is no longer on the order.');
      const left = await tx.purchaseOrderItem.count({
        where: { orderId: row.orderId },
      });
      if (left === 1 && order.status !== 'pending') {
        throw AppException.validation(
          'This is the only product of the order. Delete the order instead, or add another product first.',
        );
      }
      if (item.receivedQty > 0)
        await this.unreceive(tx, item, 0, events, actorId);
      await tx.purchaseOrderItem.delete({ where: { id: itemId } });
      await this.retotal(tx, order, totals, 'all');
      await log(
        tx,
        row.orderId,
        'item_removed',
        {
          sku: item.skuCode,
          product: item.productName,
          qty: item.qty,
          ...PurchaseOrdersWriteService.kept(order, totals),
        },
        actorId,
      );
    };
    await this.write('product removed', row.orderId, actorId, remove);
    return row.orderId;
  }

  /**
   * The totals after a product change. The latest edit wins: a new price or
   * quantity goes back to qty x price, a new VAT % replaces a typed VAT. On a
   * locked order `keep` types every total as it was, so nothing in finance moves.
   */
  private async retotal(
    tx: Tx,
    before: PurchaseOrder,
    choice: TotalsChoice | null | undefined,
    moved: 'all' | 'tax' | 'none',
  ): Promise<void> {
    const keep = isLocked(before) && choice === 'keep';
    await tx.purchaseOrder.update({
      where: { id: before.id },
      data: keep
        ? {
            buyingTyped: before.buyingTotal,
            sellingTyped: before.sellingTotal,
            taxTyped: before.taxTotal,
          }
        : moved === 'all'
          ? { buyingTyped: null, sellingTyped: null, taxTyped: null }
          : moved === 'tax'
            ? { taxTyped: null }
            : {},
    });
    const after = await recalc(tx, before.id);
    if (before.status !== 'pending') assertWorth(after);
  }

  private static kept(
    order: PurchaseOrder,
    choice: TotalsChoice | null | undefined,
  ): { totals?: TotalsChoice } {
    return isLocked(order) && choice ? { totals: choice } : {};
  }

  /** Fewer units arrived than was written: out of stock and out of the arrivals. */
  private async unreceive(
    tx: Tx,
    item: PurchaseOrderItem,
    received: number,
    events: StockEvent[],
    actorId: bigint,
  ): Promise<void> {
    const added = Math.min(item.addedQty, received);
    events.push(
      ...(await this.moves.takeBack(
        tx,
        [{ item, units: item.addedQty - added }],
        actorId,
      )),
    );
    await tx.purchaseOrderItem.update({
      where: { id: item.id },
      data: {
        receivedQty: received,
        handledQty: Math.min(item.handledQty, received),
        addedQty: added,
      },
    });
    // The newest arrivals give the units back first.
    let left = item.receivedQty - received;
    const lines = await tx.purchaseDeliveryLine.findMany({
      where: { itemId: item.id, delivery: { voidedAt: null } },
      orderBy: { deliveryId: 'desc' },
    });
    for (const l of lines) {
      if (left <= 0) break;
      const off = Math.min(left, l.qty);
      left -= off;
      const where = {
        deliveryId_itemId: { deliveryId: l.deliveryId, itemId: l.itemId },
      };
      if (off < l.qty) {
        await tx.purchaseDeliveryLine.update({
          where,
          data: { qty: l.qty - off },
        });
        continue;
      }
      await tx.purchaseDeliveryLine.delete({ where });
      if (
        (await tx.purchaseDeliveryLine.count({
          where: { deliveryId: l.deliveryId },
        })) === 0
      ) {
        await tx.purchaseDelivery.update({
          where: { id: l.deliveryId },
          data: { voidedAt: new Date() },
        });
      }
    }
  }

  async setTotals(
    input: SetPurchaseTotalsInput,
    actorId: bigint,
    caps: PurchaseCaps,
    unlock = false,
  ): Promise<void> {
    if (
      (input.buying !== undefined ||
        input.deliveryFees !== undefined ||
        input.tax !== undefined) &&
      !caps.costs
    ) {
      throw AppException.forbidden();
    }
    const id = BigInt(input.orderId);
    await this.write('totals edited', id, actorId, async (tx) => {
      const order = await lockOrder(tx, id);
      assertEditable(order, unlock, input.totals);
      if (order.orderedQty === 0)
        throw AppException.validation('Add a product first.');
      // The latest edit wins: a new buying total carries the VAT with it, when
      // the products have one.
      const vatFollows =
        input.buying !== undefined &&
        input.tax === undefined &&
        (await tx.purchaseOrderItem.count({
          where: { orderId: id, taxPercent: { gt: 0 } },
        })) > 0;
      const dec = (
        v: string | null | undefined,
      ): Prisma.Decimal | null | undefined =>
        v === undefined ? undefined : v === null ? null : new D(v);
      await tx.purchaseOrder.update({
        where: { id },
        data: {
          sellingTyped: dec(input.selling),
          buyingTyped: dec(input.buying),
          taxTyped: vatFollows ? null : dec(input.tax),
        },
      });
      const after = await recalc(
        tx,
        id,
        input.deliveryFees === undefined
          ? undefined
          : new D(input.deliveryFees ?? 0),
      );
      if (order.status !== 'pending') assertWorth(after);
      const data: LogData = {};
      if (input.selling !== undefined) {
        data.selling = [
          order.sellingTotal.toFixed(2),
          after.sellingTotal.toFixed(2),
        ];
      }
      const cost: Record<string, unknown> = {};
      if (input.buying !== undefined) {
        cost.buying = [
          order.buyingTotal.toFixed(2),
          after.buyingTotal.toFixed(2),
        ];
      }
      if (input.deliveryFees !== undefined) {
        cost.deliveryFees = [
          order.deliveryFees.toFixed(2),
          after.deliveryFees.toFixed(2),
        ];
      }
      if (!order.taxTotal.eq(after.taxTotal)) {
        cost.tax = [order.taxTotal.toFixed(2), after.taxTotal.toFixed(2)];
      }
      if (Object.keys(cost).length) data.cost = cost;
      await log(
        tx,
        id,
        'totals_edited',
        { ...data, currency: order.currencyCode },
        actorId,
      );
    });
  }

  // ── Status, complaint, delete ─────────────────────────────────────────────

  async setStatus(
    id: bigint,
    to: PurchaseOrderStatus,
    actorId: bigint,
  ): Promise<void> {
    await this.write(`status ${to}`, id, actorId, async (tx) => {
      const order = await lockOrder(tx, id);
      if (!nextStatuses(order.status).includes(to)) {
        throw AppException.conflict(
          `Can't move from ${order.status.replace('_', ' ')} to ${to.replace('_', ' ')}.`,
          { rule: 'status_flow' },
        );
      }
      if (to === 'finished') {
        throw AppException.conflict(
          'Finishing goes through the stock confirmation.',
          { rule: 'use_stock' },
        );
      }
      if (to === 'payment_approval') {
        if (!order.supplierId)
          throw AppException.validation('Pick a supplier first.');
      }
      if (to !== 'cancelled') assertWorth(order);
      if (to === 'processing' && order.paymentState === 'unset') {
        throw AppException.validation(
          'Set the supplier payment first: credit or paid.',
          { rule: 'needs_payment' },
        );
      }
      if (to === 'cancelled' && order.paidTotal.gt(0)) {
        throw AppException.conflict(
          `${order.paidTotal.toFixed(2)} ${order.currencyCode} was already paid for this order. Remove the payments first, then cancel it.`,
          { rule: 'has_payments' },
        );
      }
      if (to === 'cancelled') {
        // Nothing is owed for an order that will not happen.
        await tx.purchasePayment.updateMany({
          where: { orderId: id, voidedAt: null },
          data: {
            voidedAt: new Date(),
            voidedBy: actorId,
            voidReason: 'Cancelled',
          },
        });
      }
      await tx.purchaseOrder.update({
        where: { id },
        data: { status: to, statusAt: new Date(), statusBy: actorId },
      });
      await recalc(tx, id);
      await log(tx, id, 'status', { from: order.status, to }, actorId);
    });
  }

  async setComplaint(
    id: bigint,
    typed: string | null,
    actorId: bigint,
  ): Promise<void> {
    const hide = await this.hiderFor(typed);
    await this.write('complaint', id, actorId, async (tx) => {
      const order = await lockOrder(tx, id);
      const complaint = hide ? hide.restore(order.complaint, typed) : typed;
      // Removing one always works, whatever happened to the order since.
      if (complaint && order.status !== 'finished') {
        throw AppException.conflict(
          'A complaint can be written once the order is finished.',
        );
      }
      await tx.purchaseOrder.update({ where: { id }, data: { complaint } });
      await log(
        tx,
        id,
        complaint ? 'complaint' : 'complaint_removed',
        complaint ? { text: complaint } : null,
        actorId,
      );
    });
  }

  /**
   * Deletes an order. One that holds money, goods or stock needs a choice:
   *   update  it goes with everything in it: payments, arrivals, units in stock
   *   keep    it leaves the list, but its money stays counted in the wallets
   */
  async remove(
    id: bigint,
    actorId: bigint,
    choice?: TotalsChoice | null,
  ): Promise<void> {
    await this.write('deleted', id, actorId, async (tx, events) => {
      await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${id} FOR UPDATE`;
      const order = await tx.purchaseOrder.findUnique({ where: { id } });
      if (!order || (order.deletedAt && !order.financeKept))
        throw AppException.notFound('This order was already deleted.');
      if (order.deletedAt && choice === 'keep')
        throw AppException.conflict(
          'This order is already deleted and its money is still counted.',
        );
      const counted = isCounted(order);
      if (
        !choice &&
        (counted || order.paidTotal.gt(0) || order.receivedQty > 0)
      ) {
        throw AppException.conflict(
          'This order has money or goods in it. Choose what happens to them first.',
          { rule: 'needs_choice' },
        );
      }
      const keep = choice === 'keep' && counted;
      if (!keep) events.push(...(await this.wipe(tx, order, 'full', actorId)));
      await tx.purchaseOrder.update({
        where: { id },
        data: { deletedAt: order.deletedAt ?? new Date(), financeKept: keep },
      });
      await log(
        tx,
        id,
        'deleted',
        counted ? { totals: keep ? 'keep' : 'update' } : null,
        actorId,
      );
    });
  }

  // ── Resets ────────────────────────────────────────────────────────────────

  async resetIn(
    tx: Tx,
    orderId: bigint,
    type: PurchaseResetType,
    actorId: bigint,
  ): Promise<StockEvent[]> {
    const order = await lockOrder(tx, orderId);
    const events = await this.wipe(tx, order, type, actorId);
    const status =
      type === 'full'
        ? 'pending'
        : type === 'products' && order.status !== 'pending'
          ? 'payment_approval'
          : type === 'received_goods' && order.status === 'finished'
            ? 'processing'
            : order.status;
    if (status !== order.status) {
      await tx.purchaseOrder.update({
        where: { id: orderId },
        data: { status, statusAt: new Date(), statusBy: actorId },
      });
    }
    await recalc(tx, orderId);
    await log(
      tx,
      orderId,
      'reset',
      {
        type,
        from: order.status,
        to: status,
        stock: events.map((e) => ({ sku: e.code, qty: e.after - e.before })),
      },
      actorId,
    );
    return events;
  }

  /** Everything this reset names is gone, by force. The history keeps the trace. */
  private async wipe(
    tx: Tx,
    { id: orderId }: PurchaseOrder,
    type: PurchaseResetType,
    actorId: bigint,
  ): Promise<StockEvent[]> {
    const now = new Date();
    const goods = type !== 'supplier_payment';
    const products = type === 'products' || type === 'full';
    const events = goods
      ? await this.moves.takeBack(
          tx,
          (
            await tx.purchaseOrderItem.findMany({
              where: { orderId, addedQty: { gt: 0 } },
              orderBy: { id: 'asc' },
            })
          ).map((item) => ({ item, units: item.addedQty })),
          actorId,
        )
      : [];
    if (type !== 'received_goods') {
      await tx.purchasePayment.updateMany({
        where: { orderId, voidedAt: null },
        data: { voidedAt: now, voidedBy: actorId, voidReason: RESET_REASON },
      });
    }
    if (goods) {
      await tx.purchaseDelivery.updateMany({
        where: { orderId, voidedAt: null },
        data: { voidedAt: now },
      });
    }
    if (products) await tx.purchaseOrderItem.deleteMany({ where: { orderId } });
    else if (goods) {
      await tx.purchaseOrderItem.updateMany({
        where: { orderId },
        data: { receivedQty: 0, handledQty: 0, addedQty: 0 },
      });
    }
    await tx.purchaseOrder.update({
      where: { id: orderId },
      data: {
        ...(goods ? { finishedAt: null, complaint: null } : {}),
        ...(products
          ? {
              buyingTyped: null,
              sellingTyped: null,
              taxTyped: null,
              deliveryFees: 0,
              // The payments were voided above.
              paidTotal: 0,
            }
          : {}),
      },
    });
    return events;
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  /** Only when a text comes back with ****** in it, which is rare. */
  private async hiderFor(
    ...texts: ReadonlyArray<string | string[] | null | undefined>
  ): Promise<ContactHider | null> {
    return texts.flat().some((t) => t?.includes(HIDDEN))
      ? this.contacts.hider({ contact: false })
      : null;
  }

  private static info(input: PurchaseOrderInfoInput): {
    fromCountryId?: number | null;
    fromCity?: string | null;
    toCountryId?: number | null;
    transport?: PurchaseOrderInfoInput['transport'];
    deadline?: Date | null;
    note?: string | null;
    codes?: Prisma.InputJsonValue | typeof Prisma.DbNull;
  } {
    return {
      fromCountryId: input.fromCountryId,
      fromCity: input.fromCity,
      toCountryId: input.toCountryId,
      transport: input.transport,
      deadline: day(input.deadline),
      note: input.note,
      codes:
        input.codes === undefined
          ? undefined
          : input.codes?.length
            ? input.codes
            : Prisma.DbNull,
    };
  }

  private static changes(
    order: PurchaseOrder,
    input: PurchaseOrderInfoInput,
  ): LogData {
    const out: LogData = {};
    const put = (key: string, from: unknown, to: unknown): void => {
      if (
        to !== undefined &&
        JSON.stringify(from ?? null) !== JSON.stringify(to ?? null)
      ) {
        out[key] = [from ?? null, to ?? null];
      }
    };
    put('fromCountryId', order.fromCountryId, input.fromCountryId);
    put('fromCity', order.fromCity, input.fromCity);
    put('toCountryId', order.toCountryId, input.toCountryId);
    put('transport', order.transport, input.transport);
    put('deadline', text(order.deadline), input.deadline);
    put('note', order.note, input.note);
    put(
      'codes',
      order.codes,
      input.codes?.length
        ? input.codes
        : input.codes === undefined
          ? undefined
          : null,
    );
    return out;
  }

  private async lockSupplier(
    tx: Tx,
    id: number,
  ): Promise<{ id: number; name: string; currencyCode: string }> {
    await tx.$queryRaw`SELECT id FROM purchase_suppliers WHERE id = ${id} FOR SHARE`;
    const s = await tx.purchaseSupplier.findFirst({
      where: { id, archivedAt: null },
      select: { id: true, name: true, currencyCode: true },
    });
    if (!s)
      throw AppException.validation(
        'This supplier is archived or no longer exists.',
      );
    return s;
  }

  private async checkCountries(input: PurchaseOrderInfoInput): Promise<void> {
    const ids = [input.fromCountryId, input.toCountryId].filter(
      (v): v is number => !!v,
    );
    if (ids.length === 0) return;
    const n = await this.db.country.count({
      where: { id: { in: ids }, deletedAt: null },
    });
    if (n !== new Set(ids).size)
      throw AppException.validation('This country no longer exists.');
  }

  private async rate(currency: string): Promise<Prisma.Decimal> {
    return this.need(await liveRates(this.db, [currency]), currency);
  }

  private need(
    rates: Map<string, Prisma.Decimal>,
    currency: string,
  ): Prisma.Decimal {
    const r = rates.get(currency);
    if (!r)
      throw AppException.validation(
        `There is no exchange rate for ${currency}.`,
      );
    return r;
  }
}
