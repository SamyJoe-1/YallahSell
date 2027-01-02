import { HIDDEN, type PurchaseCaps } from '../purchases.access';
import type { PurchaseOrderDetailModel } from '../purchases.models';
import { chars, ltr, visual } from './bidi';
import type { Paper } from './paper';
import {
  clientOf,
  deliveryLog,
  paymentLog,
  PurchasePapers,
  type PaperBook,
} from './purchase-papers';

/** What the eye meets from left to right; Arabic words stay in reading order. */
const seen = (text: string, rtl = true): string[] =>
  visual(chars(text, 0), rtl)
    .map((p) => p.text)
    .filter((t) => t.trim() !== '');

describe('direction of mixed text', () => {
  it('keeps numbers whole in an Arabic line', () => {
    expect(seen('تم استلام 1,250 وحدة')).toEqual([
      'وحدة',
      '1,250',
      'استلام',
      'تم',
    ]);
  });

  it('puts a Latin value on the left of its Arabic label', () => {
    expect(seen(`الهاتف: ${ltr('+966 55')}`).join('')).toBe('+966 55:الهاتف');
  });

  it('turns the brackets round an Arabic word', () => {
    expect(seen('جهاز (أسود)')).toEqual(['(', 'أسود', ')', 'جهاز']);
  });

  it('keeps an Arabic word readable inside an English line', () => {
    expect(seen('Bag جديد 2', false).join('|')).toBe('Bag |2|جديد');
  });

  it('never hands the font a digit next to a slash', () => {
    const pieces = seen(ltr('15/01/2027'));
    expect(pieces.join('')).toBe('15/01/2027');
    expect(pieces.some((p) => /\d\/|\/\d/.test(p))).toBe(false);
  });

  it('drops invisible marks', () => {
    expect(seen('a\u200eb\u202c', false)).toEqual(['ab']);
  });
});

const item = (over: object): object => ({
  id: '1',
  productId: 1,
  productName: 'Leech Oil',
  skuCode: 'SA-1',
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
  ...over,
});
const detail = (order: object = {}, over: object = {}) =>
  ({
    order: {
      id: '7',
      ref: 'YS-7',
      status: 'processing',
      paymentState: 'credit',
      counted: true,
      currencyCode: 'SAR',
      exchangeRate: '3.75',
      deadline: null,
      fromCountryId: 2,
      fromCity: 'Yiwu',
      toCountryId: 1,
      transport: 'sea',
      codes: ['00191'],
      note: null,
      createdAt: '2026-12-03T10:00:00.000Z',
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
      ...order,
    },
    supplier: {
      name: 'Test Co',
      phone: '+966500000000',
      email: null,
      bank: {
        bankName: 'Test Bank',
        accountName: null,
        accountNumber: '111',
        swift: null,
        iban: 'SA00',
      },
    },
    items: [item({})],
    deliveries: [
      {
        id: '3',
        receivedAt: '2026-12-08T10:00:00.000Z',
        by: 'B',
        lines: [{ productName: 'Leech Oil', skuCode: 'SA-1', qty: 20 }],
      },
      {
        id: '1',
        receivedAt: '2026-12-06T10:00:00.000Z',
        by: 'A',
        lines: [{ productName: 'Leech Oil', skuCode: 'SA-1', qty: 40 }],
      },
    ],
    payments: [
      ['3', 'paid', '200.10', null, 'REF-3'],
      ['2', 'paid', '499.90', null, null],
      ['4', 'paid', '80.00', '2026-12-10T10:00:00.000Z', null],
      ['1', 'credit', '1200.00', null, null],
    ].map(([id, kind, amount, voidedAt, reference]) => ({
      id,
      kind,
      amount,
      voidedAt,
      reference,
      note: null,
      by: 'A',
      paidAt: `2026-12-0${id}T10:00:00.000Z`,
    })),
    ...over,
  }) as unknown as PurchaseOrderDetailModel;

const book: PaperBook = {
  countries: new Map([
    [1, { id: 1, code: 'SA', nameEn: 'Saudi Arabia', nameAr: 'السعودية' }],
    [2, { id: 2, code: 'CN', nameEn: 'China', nameAr: 'الصين' }],
  ]),
  titles: new Map([[1, 'زيت العلق']]),
};
const all: PurchaseCaps = {
  contact: true,
  costs: true,
  payments: true,
  pii: true,
};

/** Really draws the PDF, then hands back its words and its size in pages. */
async function printed(
  draw: (p: PurchasePapers) => Promise<Buffer>,
): Promise<{ text: string; pages: number }> {
  const papers = new PurchasePapers();
  let words: string[] = [];
  const save = papers.save.bind(papers);
  papers.save = (p: Paper) => {
    words = p.texts;
    return save(p);
  };
  const file = await draw(papers);
  expect(file.subarray(0, 4).toString()).toBe('%PDF');
  return {
    text: words.join('\n'),
    pages: file.toString('latin1').split(/\/Type \/Page\b/).length - 1,
  };
}
async function* one(
  ...d: PurchaseOrderDetailModel[]
): AsyncGenerator<PurchaseOrderDetailModel[]> {
  yield await Promise.resolve(d);
}

describe('the logs on the paper', () => {
  it('counts deliveries oldest first and skips a removed one', () => {
    expect(
      deliveryLog(detail()).map((d) => [d.qty, d.running, d.full]),
    ).toEqual([
      [40, 40, false],
      [20, 60, false],
    ]);
  });

  it('says full once everything arrived, and never above the order', () => {
    const d = detail({ orderedQty: 50 });
    expect(deliveryLog(d).map((x) => [x.running, x.full])).toEqual([
      [40, false],
      [50, true],
    ]);
  });

  it('shows what was left after each payment, to the halala', () => {
    expect(paymentLog(detail()).map((p) => [p.amount, p.left])).toEqual([
      ['499.90', '700.10'],
      ['200.10', '500.00'],
    ]);
  });

  it('names the merchant only when the whole order is his', () => {
    const with2 = (a: string | null, b: string | null) =>
      detail({}, { items: [item({ skuOwner: a }), item({ skuOwner: b })] });
    expect(clientOf(with2('#7 omar', '#7 omar'))).toBe('#7 omar');
    expect(clientOf(with2('#7 omar', null))).toBe('YallahSell');
    expect(clientOf(with2(null, null))).toBe('YallahSell');
  });
});

describe('the papers', () => {
  it('order: every section of the original', async () => {
    const { text } = await printed((p) => p.order(detail(), book, all));
    for (const part of [
      'زيت العلق',
      'الصين - Yiwu',
      'سعر الصرف 3.75',
      '60 / 100 (60%)',
      'IBAN: SA00',
      'SAR 2,100.00',
      'REF-3',
      'SAR 700.10',
      '40 وحدة متبقية',
    ])
      expect(text).toContain(part);
  });

  it('supplier copy: no selling price, margin or client; owed with delivery', async () => {
    const { text, pages } = await printed((p) =>
      p.wallet(
        one(detail(), detail()),
        2,
        'supplier',
        () => Promise.resolve(book),
        all,
      ),
    );
    expect(pages).toBe(2);
    expect(text).toContain('SAR 1,200.00');
    for (const secret of ['3,300', '33.00', '2,100', 'هامش', 'العميل', 'البيع'])
      expect(text).not.toContain(secret);
  });

  it('without the permission buying, margin and payments print as stars', async () => {
    const X = HIDDEN;
    const d = detail(
      {
        buyingTotal: X,
        taxTotal: X,
        deliveryFees: X,
        margin: X,
        owed: X,
        paid: X,
        remaining: X,
      },
      {
        items: [
          item({
            buying: X,
            taxPercent: X,
            buyingTotal: X,
            taxTotal: X,
            margin: X,
          }),
        ],
      },
    );
    for (const p of d.payments) p.amount = X;
    const shut = { ...all, costs: false };
    const own = await printed((p) => p.order(d, book, shut));
    const his = await printed((p) =>
      p.wallet(one(d), 1, 'supplier', () => Promise.resolve(book), shut),
    );
    for (const { text } of [own, his]) {
      expect(text).toContain(X);
      expect(text).not.toMatch(
        /NaN|null|1,200|1,000|2,100|499\.90|200\.10|700\.10|500\.00/,
      );
    }
    expect(own.text).toContain('SAR 3,300.00');
  });

  it('manifest: received stays blank for the pen when nothing arrived', async () => {
    const line = {
      product: 'Oil',
      cartons: null,
      qty: 10,
      received: 0,
      receivedAt: null,
    };
    const m = {
      ref: 'YS-7',
      client: 'YallahSell',
      country: 'Saudi Arabia',
      station: 'QuikSilver',
      codes: [],
    };
    const blank = await printed((p) => p.manifest({ ...m, lines: [line] }));
    expect(blank.text).toContain('Oil | 10 units |  | ');
    expect(blank.text).not.toContain('Cartons');
    expect(blank.pages).toBe(1);
    const filled = await printed((p) =>
      p.manifest({
        ...m,
        lines: [
          {
            ...line,
            cartons: 3,
            received: 5,
            receivedAt: '2026-12-06T10:00:00.000Z',
          },
        ],
      }),
    );
    expect(filled.text).toContain('Oil | 3 | 10 units | 5 units | 06/12/2026');
  });

  it('a very long order and a huge note still print', async () => {
    const d = detail(
      { note: 'ملاحظة طويلة '.repeat(900) },
      {
        items: Array.from({ length: 300 }, () =>
          item({ productName: 'x'.repeat(250), productId: 9 }),
        ),
      },
    );
    const { pages } = await printed((p) => p.order(d, book, all));
    expect(pages).toBeGreaterThan(5);
  });
});
