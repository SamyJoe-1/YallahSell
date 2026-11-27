import { Prisma } from '../prisma/catalog/generated';
import { diffSnaps, isLocalMidnight, localDay, snapOf } from './order-money-rollup.service';

const D = (v: string | number): Prisma.Decimal => new Prisma.Decimal(v);

function row(over: Record<string, unknown> = {}) {
  return {
    id: 1n,
    created_at: new Date(2026, 9, 14, 13, 5),
    merchant_id: 7n,
    agent_id: null,
    country_id: 1,
    type: 'drop_shipping',
    status: 'pending',
    currency_code: 'SAR',
    exchange_rate: D(4),
    grand_total: D(500),
    primary_cost_total: D(200),
    lift_cost_total: D(0),
    free_gift_cost: D(0),
    delivery_fee: D(30),
    callcenter_fee: D(10),
    rto_fee: D(0),
    fees_total: null,
    deleted_at: null,
    ...over,
  } as never;
}

describe('snapOf', () => {
  it('reduces an order to day + dims + three sums', () => {
    const s = snapOf(row())!;
    expect(s.day).toBe('2026-10-14');
    expect(s.agentId).toBe(0n);
    expect(s.grand.toFixed(2)).toBe('500.00');
    expect(s.margin.toFixed(2)).toBe('260.00');
    expect(s.retFees.toFixed(2)).toBe('0.00');
  });

  it('counts fees_total in both margin and return fees', () => {
    const s = snapOf(row({ fees_total: D(20), rto_fee: D(15) }))!;
    expect(s.margin.toFixed(2)).toBe('225.00');
    expect(s.retFees.toFixed(2)).toBe('35.00');
  });

  it('an archived order contributes nothing', () => {
    expect(snapOf(row({ deleted_at: new Date() }))).toBeNull();
  });
});

describe('diffSnaps', () => {
  const a = snapOf(row())!;

  it('identical snapshot → no change, no deltas (idempotent)', () => {
    const r = diffSnaps(new Map([['1', a]]), new Map([['1', snapOf(row())]]));
    expect(r.changed).toEqual([]);
    expect(r.deltas).toEqual([]);
  });

  it('status move = -1 from the old bucket, +1 to the new', () => {
    const b = snapOf(row({ status: 'delivered' }))!;
    const r = diffSnaps(new Map([['1', a]]), new Map([['1', b]]));
    expect(r.changed).toEqual(['1']);
    expect(r.deltas).toHaveLength(2);
    expect(r.deltas.map((d) => d.orders).sort()).toEqual([-1, 1]);
  });

  it('same bucket, new amount = one delta row carrying only the difference', () => {
    const b = snapOf(row({ grand_total: D(700) }))!;
    const r = diffSnaps(new Map([['1', a]]), new Map([['1', b]]));
    expect(r.deltas).toHaveLength(1);
    expect(r.deltas[0].orders).toBe(0);
    expect(r.deltas[0].grand.toFixed(2)).toBe('200.00');
  });

  it('new order adds, archived order removes', () => {
    expect(diffSnaps(new Map(), new Map([['1', a]])).deltas[0].orders).toBe(1);
    expect(diffSnaps(new Map([['1', a]]), new Map([['1', null]])).deltas[0].orders).toBe(-1);
  });

  it('two orders in one bucket collapse to a single upsert row', () => {
    const r = diffSnaps(new Map(), new Map([['1', a], ['2', snapOf(row({ id: 2n }))]]));
    expect(r.deltas).toHaveLength(1);
    expect(r.deltas[0].orders).toBe(2);
  });
});

describe('day helpers', () => {
  it('localDay uses the local calendar date', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
  it('only exact local midnight is rollup-answerable', () => {
    expect(isLocalMidnight(new Date(2026, 9, 14))).toBe(true);
    expect(isLocalMidnight(new Date(2026, 9, 14, 0, 1))).toBe(false);
  });
});

describe('snapOf — billing on agency (130)', () => {
  it('an order whose fees an agency pays carries NONE of them in the merchant-facing margin', () => {
    const pay = snapOf(
      row({ status: 'delivered', fee_payer_id: 99n, fees_total: D(5), rto_fee: D(0) }),
    )!;
    const own = snapOf(row({ status: 'delivered', fees_total: D(5) }))!;
    // 500 − 200 cost, with no delivery(30) / call-center(10) / profile fees(5).
    expect(pay.margin.toFixed(2)).toBe('300.00');
    expect(pay.retFees.toFixed(2)).toBe('0.00');
    // The same order billed to the merchant keeps every fee.
    expect(own.margin.toFixed(2)).toBe('255.00');
  });

  it('a returned order: the RTO fee is the payer’s too', () => {
    const pay = snapOf(
      row({ status: 'returned', fee_payer_id: 99n, rto_fee: D(12), delivery_fee: D(0), callcenter_fee: D(0) }),
    )!;
    expect(pay.retFees.toFixed(2)).toBe('0.00');
    expect(pay.margin.toFixed(2)).toBe('300.00');
  });
});
