import { HIDDEN, type PurchaseCaps } from './purchases.access';
import type { PurchaseOrderDetailModel } from './purchases.models';
import {
  deliveryTable,
  itemTable,
  orderTable,
  paymentTable,
  toExcel,
  type ExcelTable,
} from './purchase-tables';

const all: PurchaseCaps = {
  contact: true,
  costs: true,
  payments: true,
  pii: true,
};
const countries = new Map([
  [1, { id: 1, code: 'SA', nameEn: 'Saudi Arabia', nameAr: 'السعودية' }],
]);
const line = (sku: string, over: object = {}): object => ({
  productName: `Oil ${sku}`,
  skuCode: sku,
  skuVariant: null,
  skuOwner: null,
  qty: 100,
  receivedQty: 60,
  buying: '10.00',
  buyingCurrency: 'SAR',
  taxPercent: '15.00',
  selling: '33.00',
  sellingCurrency: 'SAR',
  buyingTotal: '1000.00',
  taxTotal: '150.00',
  sellingTotal: '3300.00',
  margin: '2100.00',
  ...over,
});
const order = (ref: string, over: object = {}): PurchaseOrderDetailModel =>
  ({
    order: {
      ref,
      supplierName: 'Test Co',
      status: 'processing',
      paymentState: 'credit',
      counted: true,
      deleted: false,
      currencyCode: 'SAR',
      exchangeRate: '3.75',
      deadline: null,
      fromCountryId: null,
      fromCity: null,
      toCountryId: 1,
      transport: 'sea',
      codes: ['00191'],
      note: null,
      createdAt: '2026-12-03T10:00:00.000Z',
      finishedAt: null,
      buyingTotal: '1000.00',
      taxTotal: '150.00',
      deliveryFees: '50.00',
      sellingTotal: '3300.00',
      margin: '2100.00',
      owed: '1200.00',
      paid: '700.00',
      remaining: '500.00',
      orderedQty: 100,
      receivedQty: 60,
      productsCount: 2,
      firstProduct: 'Oil A',
      firstSku: 'A',
      ...over,
    },
    supplier: {
      phone: '0501234567',
      email: null,
      bank: {
        bankName: 'Bank',
        accountName: null,
        accountNumber: '00111',
        swift: null,
        iban: 'SA00',
      },
    },
    items: [line('A'), line('B')],
    deliveries: [
      {
        id: '1',
        receivedAt: '2026-12-06T10:00:00.000Z',
        by: 'A',
        lines: [
          { productName: 'Oil A', skuCode: 'A', qty: 40 },
          { productName: 'Oil B', skuCode: 'B', qty: 20 },
        ],
      },
    ],
    payments: [
      ['2', 'paid', '700.00', null],
      ['3', 'paid', '80.00', '2026-12-10T10:00:00.000Z'],
      ['1', 'credit', '1200.00', null],
    ].map(([id, kind, amount, voidedAt]) => ({
      id,
      kind,
      amount,
      voidedAt,
      orderRef: ref,
      supplierName: 'Test Co',
      currencyCode: 'SAR',
      reference: null,
      note: null,
      files: [],
      by: 'A',
      paidAt: `2026-12-0${id}T10:00:00.000Z`,
    })),
  }) as unknown as PurchaseOrderDetailModel;

const orders = [order('YS-7'), order('YS-8')];
const labels = (t: ExcelTable): string[] => t.columns.map((c) => c.label);
const column = (t: ExcelTable, label: string) =>
  t.columns.find((c) => c.label === label);

describe('Excel is columns and rows', () => {
  const tabs = [
    orderTable(
      orders.map((d) => d.order),
      { caps: all, countries, details: orders, bank: true },
    ),
    itemTable(orders),
    paymentTable(orders),
    deliveryTable(orders),
  ].map(toExcel);

  it('one record a row, one plain value a cell, every column named once', () => {
    expect(tabs.map((t) => [t.name, t.rows.length])).toEqual([
      ['Orders', 2],
      ['Products', 4],
      ['Payments', 4],
      ['Deliveries', 4],
    ]);
    for (const t of tabs) {
      expect(new Set(labels(t)).size).toBe(t.columns.length);
      const keys = new Set(t.columns.map((c) => c.key));
      for (const r of t.rows) {
        for (const k of keys) expect(r).toHaveProperty(k);
        for (const v of Object.values(r))
          expect(v === null || ['string', 'number'].includes(typeof v)).toBe(
            true,
          );
      }
    }
  });

  it('money is a number, a phone, code or account keeps its zeros', () => {
    expect(tabs[0].rows[0]).toMatchObject({
      buying: 1000,
      phone: '0501234567',
      codes: '00191',
      accountNumber: '00111',
      to: 'Saudi Arabia',
      created: '2026-12-03',
    });
  });

  it('a removed payment is left out and only paid ones are added up', () => {
    const t = tabs[2];
    expect(t.rows.slice(0, 2).map((r) => [r.kind, r.amount, r.left])).toEqual([
      ['Credit', 1200, null],
      ['Paid', 700, 500],
    ]);
    expect(column(t, 'Amount')).toMatchObject({
      type: 'number',
      sumIf: { key: 'kind', value: 'Paid' },
    });
    expect(column(t, 'Left after')?.type).toBe('plain');
  });

  it('two currencies are never added together', () => {
    const mixed = [order('YS-7'), order('YS-8', { currencyCode: 'USD' })];
    for (const t of [itemTable(mixed), paymentTable(mixed)])
      expect(toExcel(t).columns.some((c) => c.type === 'number')).toBe(false);
  });

  it('an order that does not count is listed but not added up', () => {
    const t = toExcel(
      orderTable([orders[0].order, order('YS-9', { counted: false }).order], {
        caps: all,
        countries,
      }),
    );
    expect(t.rows.map((r) => r.counted)).toEqual(['Yes', 'No']);
    expect(column(t, 'Buying')?.sumIf).toEqual({
      key: 'counted',
      value: 'Yes',
    });
  });

  it("the supplier's copy has no selling price, margin or client", () => {
    const his = [
      orderTable(
        orders.map((d) => d.order),
        { caps: all, countries, details: orders, theirs: true },
      ),
      itemTable(orders, true),
    ].flatMap((t) => labels(toExcel(t)));
    expect(his.join()).not.toMatch(/Selling|Margin|Client|Note/);
  });

  it('without the permission buying, margin and payments are stars, never added up', () => {
    const X = HIDDEN;
    const shut = { ...all, costs: false };
    const d = order('YS-7', {
      buyingTotal: X,
      taxTotal: X,
      deliveryFees: X,
      margin: X,
      owed: X,
      paid: X,
      remaining: X,
    });
    for (const i of d.items)
      i.buying = i.taxPercent = i.buyingTotal = i.taxTotal = i.margin = X;
    for (const p of d.payments) p.amount = X;
    const tabs = [
      orderTable([d.order], { caps: shut, countries }),
      itemTable([d]),
      itemTable([d], true),
      paymentTable([d]),
    ].map(toExcel);
    const starred = tabs.map((t) =>
      t.columns.filter((c) => t.rows[0][c.key] === X).map((c) => c.label),
    );
    expect(starred).toEqual([
      [
        'Buying',
        'VAT',
        'Delivery fees',
        'Total Payments',
        'Margin',
        'Paid',
        'Credit',
      ],
      ['Buying / unit', 'Buying total', 'VAT %', 'VAT', 'Margin'],
      ['Buying / unit', 'Buying total', 'VAT %', 'VAT', 'Total'],
      ['Amount', 'Files'],
    ]);
    // Only the selling side is left to add up.
    expect(
      tabs.map((t) =>
        t.columns.filter((c) => c.type === 'number').map((c) => c.label),
      ),
    ).toEqual([['Selling'], ['Selling total'], [], []]);
    expect(JSON.stringify(tabs)).not.toMatch(/NaN|null,"margin/);
  });
});
