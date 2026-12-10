import {
  bulkColumns,
  parseMoneyCell,
  parseProductIdCell,
  parseStatusCell,
  parseStockCell,
  parseToggleCell,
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

  it('toggle: blank leaves as is; show/hide words in English, Arabic and digits', () => {
    expect(parseToggleCell('', 'X')).toEqual({ ok: true, value: null });
    expect(parseToggleCell('Show', 'X')).toEqual({ ok: true, value: true });
    expect(parseToggleCell('HIDE', 'X')).toEqual({ ok: true, value: false });
    expect(parseToggleCell('١', 'X')).toEqual({ ok: true, value: true });
    expect(parseToggleCell('إخفاء', 'X')).toEqual({ ok: true, value: false });
    expect(parseToggleCell('maybe', 'X').ok).toBe(false);
  });

  it('status: key or label, any case; junk refused', () => {
    expect(parseStatusCell('')).toEqual({ ok: true, value: null });
    expect(parseStatusCell('accepted_admin')).toEqual({ ok: true, value: 'accepted_admin' });
    expect(parseStatusCell('Accepted — Live')).toEqual({ ok: true, value: 'accepted_admin' });
    expect(parseStatusCell('rejected - moderator')).toEqual({ ok: true, value: 'rejected_moderator' });
    expect(parseStatusCell('published').ok).toBe(false);
  });

  it('columns: status action has four optional product-level columns', () => {
    const cols = bulkColumns('status');
    expect(cols.map((c) => c.key)).toEqual([
      'sku', 'product_id', 'show_price', 'show_stock', 'visibility', 'status',
    ]);
    expect(cols.every((c) => !c.required)).toBe(true);
  });
});
