/**
 * Up-sell offerability for a SKU with NO trader price (a seller-owned wholesale
 * share has no cost basis). Regression: order #35568 — a Services merchant stored
 * an up-sell price of 20.00 and the order page still showed no Up-sell button,
 * because every SKU without a trader price was dropped before the stored price
 * was read.
 */
import { Prisma } from '../prisma/catalog/generated';
import { SellPriceService } from './sell-price.service';

const D = (v: string | number) => new Prisma.Decimal(v);

function make(stored: Array<{ skuId: bigint; upSellPrice: Prisma.Decimal | null }>) {
  const db = { productSellPrice: { findMany: jest.fn().mockResolvedValue(stored) } };
  const cache = { set: jest.fn().mockResolvedValue(undefined) };
  const rules = { forMerchant: jest.fn().mockResolvedValue({}) };
  return new SellPriceService(db as never, cache as never, rules as never);
}

describe('SellPriceService.upSellMap — SKU without a trader price', () => {
  it('offers the STORED up-sell price even with no cost basis (wholesale)', async () => {
    const svc = make([{ skuId: 1278n, upSellPrice: D(20) }]);
    const m = await svc.upSellMap(694n, [{ id: 1278n, traderPrice: null, countryId: 5 }]);
    expect(m.get(1278n)).toBe('20.00');
  });

  it('does NOT offer one when nothing is stored and there is nothing to derive from', async () => {
    const svc = make([]);
    const m = await svc.upSellMap(694n, [{ id: 1278n, traderPrice: null, countryId: 5 }]);
    expect(m.has(1278n)).toBe(false);
  });

  it('does not offer a stored row whose up-sell price is null', async () => {
    const svc = make([{ skuId: 1278n, upSellPrice: null }]);
    const m = await svc.upSellMap(694n, [{ id: 1278n, traderPrice: null, countryId: 5 }]);
    expect(m.has(1278n)).toBe(false);
  });
});
