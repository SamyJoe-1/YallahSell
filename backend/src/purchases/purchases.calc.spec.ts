import { Prisma } from '../prisma/catalog/generated';
import {
  cardMoney,
  cardPieces,
  canFinish,
  crossRate,
  deadlineState,
  lineMargins,
  lineTotals,
  nextStatuses,
  orderTotals,
  parseOrderRefs,
  parseOrderSearch,
  paymentState,
  receivingState,
  suggestedAdd,
  type CalcLine,
} from './purchases.calc';

const D = Prisma.Decimal;
const line = (
  qty: number,
  buying: number,
  selling: number,
  extra: Partial<
    Record<'taxPercent' | 'buyingRate' | 'sellingRate', number | string>
  > = {},
): CalcLine => ({
  qty,
  buying: new D(buying),
  buyingRate: new D(extra.buyingRate ?? 1),
  taxPercent: new D(extra.taxPercent ?? 0),
  selling: new D(selling),
  sellingRate: new D(extra.sellingRate ?? 1),
});
const auto = { buying: null, selling: null };
const n = (o: object): Record<string, number> =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Number(v)]));

describe('cards above the orders', () => {
  const group = (
    currencyCode: string,
    rate: number,
    [buy, tax, fees, sell, paid]: number[],
  ) => ({
    currencyCode,
    exchangeRate: new D(rate),
    _count: { _all: 1 },
    _sum: {
      buyingTotal: new D(buy),
      taxTotal: new D(tax),
      deliveryFees: new D(fees),
      sellingTotal: new D(sell),
      paidTotal: new D(paid),
    },
  });

  it('keeps one currency, and unpaid delivery is credit', () => {
    const m = cardMoney([
      group('SAR', 3.75, [100, 15, 10, 200, 50]),
      group('SAR', 3.76, [50, 0, 0, 40, 50]),
    ]);
    expect(m.currency).toBe('SAR');
    expect(m.orders).toBe(2);
    expect(Number(m.buying)).toBe(150);
    expect(Number(m.total)).toBe(175);
    expect(Number(m.paid)).toBe(100);
    expect(Number(m.credit)).toBe(75);
    expect(Number(m.margin)).toBe(65);
  });

  it('turns mixed currencies into USD', () => {
    const m = cardMoney([
      group('SAR', 3.75, [100, 0, 0, 200, 0]),
      group('EGP', 47, [100, 0, 10, 300, 0]),
    ]);
    expect(m.currency).toBe('USD');
    expect(Number(m.buying)).toBe(28.79);
    expect(Number(m.total)).toBe(29.01);
    expect(Number(m.selling)).toBe(59.72);
    expect(Number(m.margin)).toBe(30.71);
  });

  it('is zero without orders', () => {
    expect(Number(cardMoney([]).total)).toBe(0);
    expect(cardPieces([])).toEqual({ total: 0, receiving: 0, received: 0 });
  });

  it('counts pieces on the way only on processing orders', () => {
    expect(
      cardPieces([
        { status: 'pending', _sum: { orderedQty: 5, receivedQty: 0 } },
        { status: 'processing', _sum: { orderedQty: 20, receivedQty: 8 } },
      ]),
    ).toEqual({ total: 25, receiving: 12, received: 8 });
  });
});

describe('order totals', () => {
  it('multiplies price by qty', () => {
    expect(n(orderTotals([line(10, 3, 4)], auto, new D(0)))).toMatchObject({
      buying: 30,
      selling: 40,
      margin: 10,
    });
  });

  it('keeps a typed total and still reports the automatic one', () => {
    const t = orderTotals(
      [line(10, 3, 4)],
      { buying: null, selling: new D(50) },
      new D(0),
    );
    expect(n(t)).toMatchObject({ sellingAuto: 40, selling: 50, margin: 20 });
  });

  it('a typed zero is a typed number, not "automatic"', () => {
    const t = orderTotals(
      [line(10, 3, 4)],
      { buying: null, selling: new D(0) },
      new D(0),
    );
    expect(Number(t.selling)).toBe(0);
  });

  it('margin is selling - (buying + VAT + delivery); delivery is owed to the supplier', () => {
    const t = orderTotals(
      [line(100, 10, 15, { taxPercent: 15 })],
      auto,
      new D(50),
    );
    expect(n(t)).toMatchObject({
      buying: 1000,
      tax: 150,
      owed: 1200,
      margin: 300,
    });
  });

  it('a typed VAT total is the one the margin uses', () => {
    const t = orderTotals(
      [line(100, 10, 15, { taxPercent: 15 })],
      { ...auto, tax: new D(20) },
      new D(0),
    );
    expect(n(t)).toMatchObject({ tax: 20, owed: 1020, margin: 480 });
  });

  it('lines share the delivery by units and add up to the order margin', () => {
    const lines = [
      line(30, 10, 15, { taxPercent: 15 }),
      line(70, 2, 5, { taxPercent: 5 }),
    ];
    const fees = new D(50);
    const share = (typed: Parameters<typeof orderTotals>[1]): number[] => {
      const t = orderTotals(lines, typed, fees);
      return lineMargins(lines, {
        orderedQty: 100,
        buyingTotal: t.buying,
        sellingTotal: t.selling,
        taxTotal: t.tax,
        deliveryFees: fees,
      }).map(Number);
    };
    const each = share(auto);
    // 450 - 300 - 45 - 15 and 350 - 140 - 7 - 35
    expect(each).toEqual([90, 168]);
    expect(Number(orderTotals(lines, auto, fees).margin)).toBe(258);
    // Buying typed at half: the VAT halves with it, and the lines follow.
    const half = { buying: new D(220), selling: null };
    const t = orderTotals(lines, half, fees);
    expect(n(t)).toMatchObject({ buying: 220, tax: 26, margin: 504 });
    expect(share(half)).toEqual([262.5, 241.5]);
  });

  it('converts a line in another currency with its frozen rate, rounded per line', () => {
    const l = line(3, 10, 5, {
      buyingRate: '3.75',
      sellingRate: '12.21498371',
    });
    expect(n(lineTotals(l))).toEqual({
      buying: 112.5,
      tax: 0,
      selling: 183.22,
    });
  });

  it('an order without lines is all zero', () => {
    expect(n(orderTotals([], auto, new D(0)))).toMatchObject({
      owed: 0,
      margin: 0,
    });
  });
});

describe('payment state', () => {
  const s = (owed: number, paid: number, credit: boolean) =>
    paymentState(new D(owed), new D(paid), credit);
  it.each([
    [1150, 0, false, 'unset'],
    [1150, 0, true, 'credit'],
    [1150, 300, false, 'credit'],
    [1150, 1150, false, 'paid'],
    [1150, 1150, true, 'paid'],
    [0, 0, false, 'unset'],
    [0, 0, true, 'paid'],
  ] as const)(
    'owed %d, paid %d, credit %s -> %s',
    (owed, paid, credit, want) => {
      expect(s(owed, paid, credit)).toBe(want);
    },
  );
});

describe('receiving and finishing', () => {
  it('knows none, partial and full', () => {
    expect([
      receivingState(100, 0),
      receivingState(100, 1),
      receivingState(100, 100),
      receivingState(0, 0),
    ]).toEqual(['none', 'partial', 'full', 'none']);
  });
  it('finishes from exactly 30%', () => {
    expect([
      canFinish(100, 29),
      canFinish(100, 30),
      canFinish(3, 1),
      canFinish(7, 2),
      canFinish(0, 0),
    ]).toEqual([false, true, true, false, false]);
  });
  it('suggests only what was not decided on yet', () => {
    expect([
      suggestedAdd(90, 0),
      suggestedAdd(100, 90),
      suggestedAdd(90, 90),
    ]).toEqual([90, 10, 0]);
  });
});

describe('status flow', () => {
  it('follows the spec and nothing else', () => {
    expect(nextStatuses('pending')).toEqual(['payment_approval', 'cancelled']);
    expect(nextStatuses('payment_approval')).toEqual([
      'processing',
      'cancelled',
    ]);
    expect(nextStatuses('processing')).toEqual(['finished']);
    for (const s of ['finished', 'cancelled'] as const)
      expect(nextStatuses(s)).toEqual([]);
  });
});

describe('YS- search', () => {
  it('reads one or many, with or without the prefix, once each', () => {
    expect(parseOrderRefs('YS-12, ys-13 14\nYS-12 #15 ys16')).toEqual([
      12n,
      13n,
      14n,
      15n,
      16n,
    ]);
  });
  it('is null when a word is not an order id, so text search takes over', () => {
    expect(parseOrderRefs('Ahmed 12')).toBeNull();
    expect(parseOrderRefs('  ')).toBeNull();
  });
  it('ignores numbers too long to be an id', () => {
    expect(parseOrderRefs('99999999999999999999999')).toBeNull();
  });
});

describe('parseOrderSearch', () => {
  it('reads ids and SKUs, many and mixed, split by space or comma', () => {
    for (const q of ['YS-12 SA-1 303', 'YS-12, SA-1, 303']) {
      const s = parseOrderSearch(q);
      expect(s.ids).toEqual([12n, 303n]);
      expect(s.codes).toEqual(expect.arrayContaining(['SA-1', '303']));
    }
    expect(parseOrderSearch('YS-12, SA-1').texts).toEqual([]);
  });
  it('never looks for a bare number inside names', () => {
    expect(parseOrderSearch('303')).toEqual({
      ids: [303n],
      codes: ['303'],
      texts: [],
    });
  });
  it('keeps a name with a number one phrase, not an order id', () => {
    const s = parseOrderSearch('Ahmed 12');
    expect(s.ids).toEqual([]);
    expect(s.texts).toEqual([['Ahmed', '12']]);
  });
  it('half a SKU alone is still searched as text', () => {
    expect(parseOrderSearch('SA-1').texts).toEqual([['SA-1']]);
  });
  it('mixes names and codes between commas', () => {
    const s = parseOrderSearch('Leech Oil, YS-12');
    expect(s.ids).toEqual([12n]);
    expect(s.texts).toEqual([['Leech', 'Oil']]);
  });
});

describe('deadline', () => {
  const now = new Date('2026-12-24T10:00:00Z');
  const day = (d: string) => new Date(`${d}T00:00:00Z`);
  it('warns within 48h, is late only after the day itself ends, silent when closed', () => {
    expect(deadlineState(day('2026-12-30'), 'processing', now)).toBe('ok');
    expect(deadlineState(day('2026-12-26'), 'processing', now)).toBe('soon');
    expect(deadlineState(day('2026-12-24'), 'processing', now)).toBe('soon');
    expect(deadlineState(day('2026-12-23'), 'processing', now)).toBe('overdue');
    expect(deadlineState(day('2026-12-23'), 'finished', now)).toBeNull();
    expect(deadlineState(day('2026-12-23'), 'cancelled', now)).toBeNull();
    expect(deadlineState(null, 'pending', now)).toBeNull();
  });
});

describe('cross rate', () => {
  it('turns units-per-USD into order currency per item currency', () => {
    expect(crossRate(new D('3.75'), new D(1)).toString()).toBe('3.75');
    expect(crossRate(new D(1), new D('3.75')).toString()).toBe('0.26666667');
    expect(crossRate(new D('3.75'), new D('3.75')).toString()).toBe('1');
  });
});
