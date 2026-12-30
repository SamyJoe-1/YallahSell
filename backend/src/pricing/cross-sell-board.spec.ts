/**
 * The cross-sell window never hides a SKU for having no product price. A missing
 * price only means there is nothing to suggest a price from.
 */
import { Prisma } from '../prisma/catalog/generated';
import { PricingService } from './pricing.service';

const RULE = { merchantProfit: '5', systemFee: '5', autoUplift: '20' };

async function board(merchantKey: bigint, traderPrice: Prisma.Decimal | null) {
  const findMany = jest.fn().mockResolvedValue([
    {
      id: 2n,
      productId: 7,
      countryId: 1,
      traderPrice,
      varietyJson: null,
      skuList: { code: 'SA-Y-2' },
      country: { code: 'SA', currencySymbol: 'SAR' },
      products: { id: 7, titleEn: 'Y', thumbnail: null },
    },
  ]);
  const db = {
    productSku: {
      findFirst: jest.fn().mockResolvedValue({
        id: 1n,
        countryId: 1,
        skuList: { code: 'SA-X-1' },
        country: { code: 'SA' },
      }),
      findMany,
    },
    skuCrossSell: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const rules = { all: jest.fn().mockResolvedValue({ 1: RULE }) };
  const authz = { hasAll: jest.fn().mockResolvedValue(true) };
  const none = {} as never;
  const svc = new PricingService(
    db as never, rules as never, none, none, authz as never, none, none,
  );
  const result = await svc.crossSellBoard(9n, 1n, merchantKey);
  return { where: findMany.mock.calls[0][0].where, sku: result.candidates[0].skus[0] };
}

describe('PricingService.crossSellBoard', () => {
  it.each([0n, 694n])('never filters on the product price (merchant %s)', async (key) => {
    expect((await board(key, null)).where).not.toHaveProperty('traderPrice');
  });

  it('lists a drop-shipping SKU with no price, without a suggested price or minimum', async () => {
    const { sku } = await board(0n, null);
    expect(sku.code).toBe('SA-Y-2');
    expect(sku.autoPrice).toBeUndefined();
    expect(sku.minPrice).toBeUndefined();
  });

  it('still suggests a price when there is one', async () => {
    const { sku } = await board(0n, new Prisma.Decimal(100));
    expect(sku.autoPrice).toBe('120.00');
    expect(sku.minPrice).toBe('110.00');
  });
});
