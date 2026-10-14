import { Prisma } from '../prisma/catalog/generated';
import { foldMoneySummary, type MoneyGroup } from './order-money-summary';

const D = (v: string | number): Prisma.Decimal => new Prisma.Decimal(v);

function g(over: Partial<MoneyGroup>): MoneyGroup {
  return {
    status: 'delivered',
    currencyCode: 'SAR',
    exchangeRate: D(4),
    count: 1,
    grandTotal: D(0),
    primaryCostTotal: D(0),
    liftCostTotal: D(0),
    freeGiftCost: D(0),
    deliveryFee: D(0),
    callcenterFee: D(0),
    rtoFee: D(0),
    feesTotal: null,
    ...over,
  };
}
const sym = (c: string): string | null => (c === 'SAR' ? 'SAR' : null);

describe('foldMoneySummary', () => {
  it('revenue skips cancelled / duplicated / returned', () => {
    const s = foldMoneySummary(
      [
        g({ status: 'pending', grandTotal: D(100), count: 2 }),
        g({ status: 'delivered', grandTotal: D(300) }),
        g({ status: 'cancelled', grandTotal: D(999) }),
        g({ status: 'duplicated', grandTotal: D(999) }),
        g({ status: 'returned', grandTotal: D(999) }),
      ],
      sym,
    );
    expect(s.revenue.count).toBe(3);
    expect(s.revenue.localAmount).toBe('400.00');
    expect(s.revenue.usdAmount).toBe('100.00');
    expect(s.revenue.currencyCode).toBe('SAR');
  });

  it('earnings = delivered margin, rate over wfd+dip+delivered+returned', () => {
    const s = foldMoneySummary(
      [
        g({
          status: 'delivered',
          count: 2,
          grandTotal: D(500),
          primaryCostTotal: D(200),
          deliveryFee: D(30),
          callcenterFee: D(10),
          feesTotal: D(20),
        }),
        g({ status: 'returned', count: 1 }),
        g({ status: 'wfd', count: 1 }),
        g({ status: 'pending', count: 5 }),
      ],
      sym,
    );
    expect(s.earnings.localAmount).toBe('240.00');
    expect(s.earnings.usdAmount).toBe('60.00');
    expect(s.delivered).toBe(2);
    expect(s.shipped).toBe(4);
  });

  it('returns = rto fee + itemised fees', () => {
    const s = foldMoneySummary(
      [g({ status: 'returned', rtoFee: D(15), feesTotal: D(5), count: 2 })],
      sym,
    );
    expect(s.returns.count).toBe(2);
    expect(s.returns.localAmount).toBe('20.00');
  });

  it('mixed currencies drop the local figure marker, keep USD', () => {
    const s = foldMoneySummary(
      [
        g({ currencyCode: 'SAR', exchangeRate: D(4), grandTotal: D(400) }),
        g({ currencyCode: 'USD', exchangeRate: D(1), grandTotal: D(50) }),
      ],
      sym,
    );
    expect(s.revenue.currencyCode).toBeNull();
    expect(s.revenue.usdAmount).toBe('150.00');
  });

  it('empty set is all zeros, no code', () => {
    const s = foldMoneySummary([], sym);
    expect(s.earnings.count).toBe(0);
    expect(s.earnings.currencyCode).toBeNull();
    expect(s.shipped).toBe(0);
  });
});
