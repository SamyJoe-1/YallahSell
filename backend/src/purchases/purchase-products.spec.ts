import { byOrders, shownPrice } from './purchase-products.service';
import type { PurchasePriceModel } from './purchases.models';

const row = (
  id: number,
  supplierId: number | null,
  buying: string | null,
  selling: string | null,
  minQty = 1,
): PurchasePriceModel => ({
  id,
  productId: 1,
  supplierId,
  supplierName: null,
  minQty,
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
  it('leaves quantity offers out', () => {
    const { price, count } = shownPrice([
      row(1, null, '5.00', null, 500),
      row(2, 7, '8.00', null),
    ]);
    expect(price).toMatchObject({ id: 2, buying: '8.00' });
    expect(count).toBe(1);
    expect(shownPrice([row(1, null, '5.00', null, 500)]).price).toBeNull();
  });
  it("puts the order's supplier first", () => {
    const two = [
      row(1, null, '7.00', '20.00'),
      row(2, 1, '6.00', null),
      row(3, 2, '5.00', null),
    ];
    expect(shownPrice(two, 1).price?.buying).toBe('6.00');
    expect(shownPrice(two, 1).price?.selling).toBe('20.00');
    expect(shownPrice(two, 3).price?.buying).toBe('7.00');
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
