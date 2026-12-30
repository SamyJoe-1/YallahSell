import { byOrders, shownPrice } from './purchase-products.service';
import type { PurchasePriceModel } from './purchases.models';

const row = (
  id: number,
  supplierId: number | null,
  buying: string | null,
  selling: string | null,
): PurchasePriceModel => ({
  id,
  productId: 1,
  supplierId,
  supplierName: null,
  buying,
  buyingCurrency: buying ? 'AED' : 'SAR',
  selling,
  sellingCurrency: 'SAR',
});

describe('shownPrice', () => {
  it('shows selling and buying saved apart as one price', () => {
    const { price, count } = shownPrice([
      row(1, null, null, '15.00'),
      row(2, 7, '8.00', null),
    ]);
    expect(price).toMatchObject({
      buying: '8.00',
      buyingCurrency: 'AED',
      selling: '15.00',
    });
    expect(count).toBe(1);
  });
  it('keeps the "any supplier" price first and counts the others', () => {
    const { price, count } = shownPrice([
      row(1, 7, '6.00', '12.00'),
      row(2, null, '8.00', '14.00'),
    ]);
    expect(price).toMatchObject({ id: 2, buying: '8.00', selling: '14.00' });
    expect(count).toBe(2);
  });
  it('is empty without prices', () => {
    expect(shownPrice([])).toEqual({ price: null, count: 0 });
  });
});

describe('byOrders', () => {
  it('puts the most ordered first and keeps the rest as they came', () => {
    expect(byOrders([9, 8, 7, 6], { 6: 5, 8: 12 })).toEqual([8, 6, 9, 7]);
  });
});
