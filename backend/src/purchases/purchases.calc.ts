import { Prisma } from '../prisma/catalog/generated';
import { cairoDay, dayDate } from './purchases.time';

/**
 * The rules of Order Purchases, without a database: what an order is worth, who
 * may move where, how much is left to pay, receive or put in stock. Every
 * service decides with these, so the page, the exports and the writes agree.
 */

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;

export type PurchaseStatus =
  'pending' | 'payment_approval' | 'processing' | 'finished' | 'cancelled';
export type PaymentState = 'unset' | 'credit' | 'paid';
export type ReceivingState = 'none' | 'partial' | 'full';

/** An order is money only from here on, and only once its payment is set. */
export const COUNTED_STATUSES = [
  'payment_approval',
  'processing',
  'finished',
] as const;

/**
 * The orders behind every number: cards, wallets, analytics, Excel totals. The
 * others (pending, cancelled, payment not set) are records on the list and count
 * as zero. SQL twin: COUNTED_ORDER_SQL.
 */
export const COUNTED_WHERE: Prisma.PurchaseOrderWhereInput = {
  status: { in: [...COUNTED_STATUSES] },
  paymentState: { not: 'unset' },
  OR: [{ deletedAt: null }, { financeKept: true }],
};

export function isCounted(o: {
  status: PurchaseStatus;
  paymentState: PaymentState;
  deletedAt: Date | null;
  financeKept: boolean;
}): boolean {
  return (
    (COUNTED_STATUSES as readonly string[]).includes(o.status) &&
    o.paymentState !== 'unset' &&
    (o.deletedAt === null || o.financeKept)
  );
}

/** Neither finished nor cancelled. */
export const OPEN_STATUSES = [
  'pending',
  'payment_approval',
  'processing',
] as const;

export const DEFAULT_CURRENCY = 'SAR';
/** An order may finish on a partial delivery, from this share on. */
export const FINISH_MIN_RECEIVED_PERCENT = 30;
/** A deadline this close is shown as a warning. */
export const DEADLINE_SOON_DAYS = 2;
const DAY_MS = 86_400_000;

const money = (v: Dec): Dec => v.toDecimalPlaces(2, D.ROUND_HALF_UP);

export interface CalcLine {
  qty: number;
  buying: Dec;
  /** Units of the order's currency per 1 unit of the price's currency. */
  buyingRate: Dec;
  taxPercent: Dec;
  selling: Dec;
  sellingRate: Dec;
}

/** One line in the order's currency. */
export function lineTotals(l: CalcLine): {
  buying: Dec;
  tax: Dec;
  selling: Dec;
} {
  const buying = money(l.buying.mul(l.qty).mul(l.buyingRate));
  return {
    buying,
    tax: money(buying.mul(l.taxPercent).div(100)),
    selling: money(l.selling.mul(l.qty).mul(l.sellingRate)),
  };
}

export interface OrderTotals {
  buyingAuto: Dec;
  sellingAuto: Dec;
  buying: Dec;
  selling: Dec;
  tax: Dec;
  /** See orderOwed. */
  owed: Dec;
  /** See orderMargin. */
  margin: Dec;
}

/** What we pay the supplier: buying + VAT + delivery fees. SQL twin: OWED_SQL. */
export function orderOwed(o: {
  buyingTotal: Dec;
  taxTotal: Dec;
  deliveryFees: Dec;
}): Dec {
  return o.buyingTotal.add(o.taxTotal).add(o.deliveryFees);
}

/** The one margin of an order: selling - (buying + VAT + delivery fees). */
export function orderMargin(o: {
  selling: Dec;
  buying: Dec;
  tax: Dec;
  deliveryFees: Dec;
}): Dec {
  return o.selling.sub(o.buying).sub(o.tax).sub(o.deliveryFees);
}

/**
 * The same margin per line. A total typed over the automatic one is shared by
 * the lines in proportion, so they always add up to the order. Delivery is paid
 * per order: a line carries its share by units. The analytics SQL does the same.
 */
export function lineMargins(
  lines: readonly CalcLine[],
  order: {
    orderedQty: number;
    buyingTotal: Dec;
    sellingTotal: Dec;
    taxTotal: Dec;
    deliveryFees: Dec;
  },
): Dec[] {
  const each = lines.map(lineTotals);
  const sum = (k: 'buying' | 'tax' | 'selling'): Dec =>
    each.reduce((a, t) => a.add(t[k]), new D(0));
  const [buying, tax, selling] = [sum('buying'), sum('tax'), sum('selling')];
  const share = (total: Dec, part: Dec, whole: Dec): Dec =>
    whole.gt(0) ? total.mul(part).div(whole) : new D(0);
  return each.map((t, i) =>
    money(
      orderMargin({
        selling: share(order.sellingTotal, t.selling, selling),
        buying: share(order.buyingTotal, t.buying, buying),
        // VAT typed on products without a VAT %: by what they cost.
        tax: tax.gt(0)
          ? share(order.taxTotal, t.tax, tax)
          : share(order.taxTotal, t.buying, buying),
        deliveryFees: share(
          order.deliveryFees,
          new D(lines[i].qty),
          new D(order.orderedQty),
        ),
      }),
    ),
  );
}

export function orderTotals(
  lines: readonly CalcLine[],
  typed: { buying: Dec | null; selling: Dec | null; tax?: Dec | null },
  deliveryFees: Dec,
): OrderTotals {
  let buyingAuto = new D(0);
  let sellingAuto = new D(0);
  let tax = new D(0);
  for (const l of lines) {
    const t = lineTotals(l);
    buyingAuto = buyingAuto.add(t.buying);
    sellingAuto = sellingAuto.add(t.selling);
    tax = tax.add(t.tax);
  }
  const buying = typed.buying ?? buyingAuto;
  const selling = typed.selling ?? sellingAuto;
  // The VAT follows a typed buying total, until a VAT is typed too.
  if (typed.tax) tax = typed.tax;
  else if (typed.buying && buyingAuto.gt(0))
    tax = money(tax.mul(typed.buying).div(buyingAuto));
  return {
    buyingAuto,
    sellingAuto,
    buying,
    selling,
    tax,
    owed: orderOwed({ buyingTotal: buying, taxTotal: tax, deliveryFees }),
    margin: orderMargin({ selling, buying, tax, deliveryFees }),
  };
}

/** Orders in several currencies are shown in this one, unless one is picked. */
export const MIXED_CURRENCY = 'USD';

/** The money cards, from sums per currency and rate. Mixed currencies become USD. */
export function cardMoney(
  groups: readonly {
    currencyCode: string;
    exchangeRate: Dec;
    _count: { _all: number };
    _sum: {
      buyingTotal: Dec | null;
      taxTotal: Dec | null;
      deliveryFees: Dec | null;
      sellingTotal: Dec | null;
      paidTotal: Dec | null;
    };
  }[],
  /** What an empty answer is counted in. */
  none = 'USD',
): {
  currency: string;
  orders: number;
  buying: Dec;
  total: Dec;
  paid: Dec;
  credit: Dec;
  selling: Dec;
  margin: Dec;
} {
  const mixed = new Set(groups.map((g) => g.currencyCode)).size > 1;
  const sum = (key: keyof (typeof groups)[number]['_sum']): Dec =>
    groups.reduce((a, g) => {
      const v = g._sum[key] ?? new D(0);
      return a.add(mixed && g.exchangeRate.gt(0) ? v.div(g.exchangeRate) : v);
    }, new D(0));
  const buying = sum('buyingTotal');
  const total = money(
    orderOwed({
      buyingTotal: buying,
      taxTotal: sum('taxTotal'),
      deliveryFees: sum('deliveryFees'),
    }),
  );
  const paid = money(sum('paidTotal'));
  const selling = money(sum('sellingTotal'));
  return {
    currency: mixed ? MIXED_CURRENCY : (groups[0]?.currencyCode ?? none),
    orders: groups.reduce((n, g) => n + g._count._all, 0),
    /** The goods alone: no VAT, no delivery. */
    buying: money(buying),
    total,
    paid,
    // From the rounded numbers, so a card always adds up on screen.
    credit: total.sub(paid),
    selling,
    margin: selling.sub(total),
  };
}

/** The Sourcing card, from the counted orders: only processing ones are on the way. */
export function cardPieces(
  groups: readonly {
    status: string;
    _sum: { orderedQty: number | null; receivedQty: number | null };
  }[],
): { total: number; receiving: number; received: number } {
  const out = { total: 0, receiving: 0, received: 0 };
  for (const g of groups) {
    const ordered = g._sum.orderedQty ?? 0;
    const received = g._sum.receivedQty ?? 0;
    out.total += ordered;
    out.received += received;
    if (g.status === 'processing') out.receiving += ordered - received;
  }
  return out;
}

/** Whatever is not paid is credit, so this can never disagree with the payments. */
export function paymentState(
  owed: Dec,
  paid: Dec,
  creditSet: boolean,
): PaymentState {
  if (!creditSet && paid.isZero()) return 'unset';
  return paid.gte(owed) ? 'paid' : 'credit';
}

export function receivingState(
  ordered: number,
  received: number,
): ReceivingState {
  if (received <= 0) return 'none';
  return received >= ordered ? 'full' : 'partial';
}

export function canFinish(ordered: number, received: number): boolean {
  return ordered > 0 && received * 100 >= ordered * FINISH_MIN_RECEIVED_PERCENT;
}

/** Received units nobody has decided on yet: what the stock pop-up starts with. */
export function suggestedAdd(received: number, handled: number): number {
  return Math.max(0, received - handled);
}

const FLOW: Record<PurchaseStatus, readonly PurchaseStatus[]> = {
  pending: ['payment_approval', 'cancelled'],
  payment_approval: ['processing', 'cancelled'],
  processing: ['finished'],
  finished: [],
  cancelled: [],
};

export function nextStatuses(status: PurchaseStatus): PurchaseStatus[] {
  return [...FLOW[status]];
}

/**
 * `YS-12`, `ys12`, `#12` or `12`, one or many. NULL when any word is something
 * else: that is a text search, not a list of orders.
 */
export function parseOrderRefs(text: string): bigint[] | null {
  const words = text.split(/[\s,;]+/).filter(Boolean);
  if (words.length === 0) return null;
  const out = new Set<bigint>();
  for (const w of words) {
    const m = /^(?:ys-?|#)?(\d{1,18})$/i.exec(w);
    if (!m) return null;
    out.add(BigInt(m[1]));
  }
  return [...out];
}

export interface OrderSearch {
  ids: bigint[];
  codes: string[];
  /** Each entry is one name or phrase: all of its words have to match. */
  texts: string[][];
}

/**
 * The one search box: order ids, SKUs and names, one or many, mixed. An order
 * is found when ANY entry matches it. A comma always splits entries; a space
 * splits them only between codes (words with a digit), because names have
 * spaces too. A bare number is an id or a whole SKU, never a piece of a name.
 */
export function parseOrderSearch(text: string): OrderSearch {
  const terms = text
    .split(/[,;\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const ids = new Set<bigint>();
  const codes = new Set<string>();
  const texts: string[][] = [];
  for (const term of terms) {
    codes.add(term);
    const words = term.split(/\s+/);
    const list = words.every((w) => /\d/.test(w));
    if (list) {
      words.forEach((w) => codes.add(w));
      const refs = words.flatMap((w) => parseOrderRefs(w) ?? []);
      refs.forEach((id) => ids.add(id));
      // Entries of a list are whole codes. Alone, half a code may be typed.
      if (refs.length === words.length) continue;
      if (terms.length > 1 && words.length === 1) continue;
    }
    texts.push(words.slice(0, 8));
  }
  return {
    ids: [...ids].slice(0, 1000),
    codes: [...codes].filter((c) => c.length <= 64).slice(0, 1000),
    texts: texts.slice(0, 20),
  };
}

/** Orders the search box finds: by id, SKU, supplier or product name. */
export function searchOrders(q: string): Prisma.PurchaseOrderWhereInput {
  const { ids, codes, texts } = parseOrderSearch(q);
  return {
    OR: [
      { id: { in: ids } },
      { items: { some: { skuCode: { in: codes } } } },
      ...texts.map((words) => ({
        AND: words.map((word) => ({
          OR: [
            { supplier: { name: { contains: word } } },
            { items: { some: { productName: { contains: word } } } },
            { items: { some: { skuCode: { startsWith: word } } } },
          ],
        })),
      })),
    ],
  };
}

/** SQL twin of `searchOrders`, on alias `o`: same entries, same orders. */
export function searchOrdersSql(q: string): Prisma.Sql {
  const { ids, codes, texts } = parseOrderSearch(q);
  const item = (match: Prisma.Sql): Prisma.Sql =>
    Prisma.sql`EXISTS (SELECT 1 FROM purchase_order_items q WHERE q.order_id = o.id AND ${match})`;
  const any = [
    ...(ids.length ? [Prisma.sql`o.id IN (${Prisma.join(ids)})`] : []),
    ...(codes.length
      ? [item(Prisma.sql`q.sku_code IN (${Prisma.join(codes)})`)]
      : []),
    ...texts.map((words) => {
      const all = words.map(
        (word) => Prisma.sql`(
          EXISTS (SELECT 1 FROM purchase_suppliers z WHERE z.id = o.supplier_id AND z.name LIKE ${`%${word}%`})
          OR ${item(Prisma.sql`(q.product_name LIKE ${`%${word}%`} OR q.sku_code LIKE ${`${word}%`})`)})`,
      );
      return Prisma.sql`(${Prisma.join(all, ' AND ')})`;
    }),
  ];
  return any.length
    ? Prisma.sql`(${Prisma.join(any, ' OR ')})`
    : Prisma.sql`1 = 0`;
}

export const orderRef = (id: bigint | number | string): string => `YS-${id}`;

/** `deadline` is a DATE (UTC midnight); it is late only once that day is over. */
export function deadlineState(
  deadline: Date | null,
  status: PurchaseStatus,
  now: Date = new Date(),
): 'ok' | 'soon' | 'overdue' | null {
  if (!deadline || status === 'finished' || status === 'cancelled') {
    return null;
  }
  const today = dayDate(cairoDay(now)).getTime();
  const days = Math.round((deadline.getTime() - today) / DAY_MS);
  if (days < 0) return 'overdue';
  return days <= DEADLINE_SOON_DAYS ? 'soon' : 'ok';
}

/**
 * Units of the order's currency per 1 unit of the item's. Both arguments are the
 * live "units per 1 USD" of `countries.exchange_rate`.
 */
export function crossRate(orderPerUsd: Dec, itemPerUsd: Dec): Dec {
  return orderPerUsd.div(itemPerUsd).toDecimalPlaces(8, D.ROUND_HALF_UP);
}
