import {
  bulkColumns,
  parseMoneyCell,
  parseProductIdCell,
  parseStockCell,
} from './bulk-actions.constants';

describe('bulk-actions cells', () => {
  it('money: blank leaves as is, junk and non-positive are refused', () => {
    expect(parseMoneyCell('', 'P')).toEqual({ ok: true, value: null });
    expect(parseMoneyCell('1,299.5', 'P')).toEqual({ ok: true, value: '1299.50' });
    expect(parseMoneyCell('١٢٣', 'P')).toEqual({ ok: true, value: '123.00' });
    expect(parseMoneyCell('0', 'P').ok).toBe(false);
    expect(parseMoneyCell('-5', 'P').ok).toBe(false);
    expect(parseMoneyCell('12abc', 'P').ok).toBe(false);
  });

  it('stock: whole units, zero allowed, blank = nothing to do', () => {
    expect(parseStockCell('')).toEqual({ ok: true, value: null });
    expect(parseStockCell('0')).toEqual({ ok: true, value: 0 });
    expect(parseStockCell('100.0')).toEqual({ ok: true, value: 100 });
    expect(parseStockCell('1.5').ok).toBe(false);
    expect(parseStockCell('-1').ok).toBe(false);
  });

  it('product id: positive integer, optional #', () => {
    expect(parseProductIdCell('#42')).toEqual({ ok: true, value: 42 });
    expect(parseProductIdCell('0').ok).toBe(false);
    expect(parseProductIdCell('abc').ok).toBe(false);
  });

  it('columns: stock action asks for stock only; price has three optional prices', () => {
    expect(bulkColumns('stock').map((c) => c.key)).toEqual(['sku', 'product_id', 'stock']);
    expect(bulkColumns('price').map((c) => c.key)).toEqual([
      'sku', 'product_id', 'product_price', 'selling_price', 'upsell_price',
    ]);
  });
});
