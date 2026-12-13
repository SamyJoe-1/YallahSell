import { skuScopeWhere, toScope } from './stock-report.sql';
import { StockLevelFilter, StockReportFilterInput } from './stock-report.models';

/**
 * 059/A — the empty-results bug for merchants, pinned at the SQL-fragment
 * level (no DB needed: `skuScopeWhere` is a pure builder over `Prisma.Sql`).
 *
 * Before this fix, `merchantId` on the scope ONLY ever matched
 * `s.merchant_id = ? OR s.owner_seller_id = ?` — a merchant working
 * marketplace (pooled drop-shipping) stock is neither, so his movements and
 * his roster were both silently empty. `merchantBroaden` is the fix: it must
 * ADD an EXISTS branch, never REPLACE the direct-ownership check (a merchant
 * must still see his own "services" SKUs too).
 */
describe('skuScopeWhere — merchant ownership broadening (059/A, 059/B)', () => {
  const baseInput: StockReportFilterInput = {
    from: '2026-01-01',
    to: '2026-01-31',
    stockLevel: StockLevelFilter.ALL,
    merchantId: '42',
  };

  it('with no merchantBroaden, only matches direct SKU ownership', () => {
    const scope = toScope(baseInput);
    const { sql, values } = skuScopeWhere(scope, { withLevel: false });
    expect(sql).toContain('s.merchant_id');
    expect(sql).toContain('s.owner_seller_id');
    expect(sql).not.toContain('order_stock_moves');
    expect(sql).not.toContain('my_products_skus');
    expect(values).toContain(42n);
  });

  it('"viaOrders" ADDS an order-ownership EXISTS branch, keeping direct ownership', () => {
    const scope = toScope(baseInput);
    const { sql, values } = skuScopeWhere(scope, {
      withLevel: false,
      merchantBroaden: 'viaOrders',
    });
    expect(sql).toContain('s.merchant_id');
    expect(sql).toContain('order_stock_moves');
    expect(sql).toContain('oo.merchant_id');
    // The merchant id parameter is bound at least twice (direct + EXISTS).
    expect(values.filter((v) => v === 42n).length).toBeGreaterThanOrEqual(2);
  });

  it('"viaMyProducts" ADDS the 059 roster EXISTS branch, keeping direct ownership', () => {
    const scope = toScope(baseInput);
    const { sql, values } = skuScopeWhere(scope, {
      withLevel: false,
      merchantBroaden: 'viaMyProducts',
    });
    expect(sql).toContain('s.merchant_id');
    expect(sql).toContain('my_products_skus');
    expect(sql).toContain('mps.merchant_id');
    expect(values.filter((v) => v === 42n).length).toBeGreaterThanOrEqual(2);
  });

  it('staff (no merchantId) never touches the merchant clause at all', () => {
    const scope = toScope({ ...baseInput, merchantId: undefined });
    const { sql } = skuScopeWhere(scope, {
      withLevel: false,
      merchantBroaden: 'viaOrders',
    });
    expect(sql).not.toContain('order_stock_moves');
    expect(sql).not.toContain('s.merchant_id');
  });
});

describe('skuScopeWhere — order history (all time)', () => {
  const input = (hasOrders?: boolean, merchantId?: string): StockReportFilterInput => ({
    from: '2026-01-01',
    to: '2026-01-31',
    stockLevel: StockLevelFilter.ALL,
    hasOrders,
    merchantId,
  });
  const where = (i: StockReportFilterInput) =>
    skuScopeWhere(toScope(i), { withLevel: false });

  it('omitted = no order predicate', () => {
    expect(where(input()).sql).not.toContain('order_items');
  });

  it('staff read the stored flag, never bounded by the date range', () => {
    const yes = where(input(true));
    expect(yes.sql).toContain('s.has_orders = 1');
    expect(yes.sql).not.toContain('order_items');
    expect(yes.values).toHaveLength(0);
    expect(where(input(false)).sql).toContain('NOT (s.has_orders = 1)');
  });

  it('a merchant-scoped viewer is answered from their own orders only', () => {
    expect(where(input(true, '42')).sql).toContain('ho.merchant_id IN');
  });
});
