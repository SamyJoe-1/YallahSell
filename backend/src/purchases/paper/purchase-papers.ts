import { Injectable } from '@nestjs/common';
import { DEFAULT_TIMEZONE } from '../../common/datetime/country-timezone';
import { HIDDEN, type PurchaseCaps } from '../purchases.access';
import type {
  PurchaseCountryModel,
  PurchaseOrderDetailModel,
  PurchaseSupplierModel,
} from '../purchases.models';
import { ltr } from './bidi';
import {
  Paper,
  type GridCell,
  type GridColumn,
  type GridFoot,
  type Line,
  type SummaryCell,
} from './paper';

/**
 * What the purchase papers say. Same sections, order and words as the papers the
 * team already knew: an order and a wallet in Arabic, the manifest in English.
 * A number its reader may not see is null in the data, and its box or column is
 * then left out.
 */

const BRAND = 'YallahSell';
const NONE = '—';

/** Everything the papers need beside the orders themselves. */
export interface PaperBook {
  countries: Map<number, PurchaseCountryModel>;
  titles: Map<number, string>;
}
export interface ManifestLine {
  product: string;
  cartons: number | null;
  qty: number;
  received: number;
  receivedAt: string | null;
}
export interface ListPaper {
  title: string;
  window: string;
  facts: Array<[string, string]>;
  note?: string;
  tables: Array<{
    name: string;
    /** `words` = the values are our own words, so they are said in Arabic. */
    columns: Array<{
      label: string;
      end: boolean;
      words: boolean;
      /** Added up under the table. */
      sum: boolean;
    }>;
    rows: Array<Array<string | number | null>>;
    cut: boolean;
    /** Rows listed as records only: never added up. */
    uncounted?: ReadonlySet<number>;
  }>;
}

const PAYMENT: Record<string, string> = {
  unset: 'غير محدد',
  credit: 'آجل',
  paid: 'تم السداد للمورّد',
};
const STATUS: Record<string, string> = {
  pending: 'قيد الانتظار',
  payment_approval: 'اعتماد الدفع',
  processing: 'قيد التنفيذ',
  finished: 'مكتمل',
  cancelled: 'ملغي',
};
const TRANSPORT: Record<string, string> = {
  air: 'شحن جوي',
  sea: 'شحن بحري',
  land: 'شحن بري',
};

/** The lists are built once, in English; the PDF says them in Arabic. */
const AR: Record<string, string> = {
  Suppliers: 'الموردون',
  Products: 'المنتجات',
  'Purchase orders': 'أوامر الشراء',
  Orders: 'الطلبات',
  'Purchases analytics': 'تحليلات المشتريات',
  Details: 'التفاصيل',
  'Unit cost': 'تكلفة الوحدة',
  ID: 'المعرّف',
  Name: 'الاسم',
  Phone: 'الهاتف',
  Email: 'البريد',
  Countries: 'الدول',
  Total: 'الإجمالي',
  Credit: 'آجل',
  Paid: 'مدفوع',
  Currency: 'العملة',
  'Buying currency': 'عملة الشراء',
  'Selling currency': 'عملة البيع',
  Category: 'التصنيف',
  Markets: 'الأسواق',
  SKU: 'الكود',
  Stock: 'المخزون',
  Buying: 'الشراء',
  Selling: 'البيع',
  Supplier: 'المورّد',
  Status: 'الحالة',
  Payment: 'السداد',
  Product: 'المنتج',
  Qty: 'الكمية',
  Received: 'المستلم',
  VAT: 'ض.ق.م',
  'Delivery fees': 'رسوم التوصيل',
  Margin: 'هامش الربح',
  Deadline: 'الموعد النهائي',
  Created: 'تاريخ الإنشاء',
  Finished: 'مكتمل',
  Section: 'القسم',
  Units: 'الوحدات',
  Lowest: 'الأقل',
  Average: 'المتوسط',
  Highest: 'الأعلى',
  Month: 'الشهر',
  Pending: 'قيد الانتظار',
  'Payment Approval': 'اعتماد الدفع',
  Processing: 'قيد التنفيذ',
  Cancelled: 'ملغي',
  Deleted: 'محذوف',
  Unset: 'غير محدد',
  'Units ordered': 'الوحدات المطلوبة',
  'Units received': 'الوحدات المستلمة',
  'Units added to stock': 'الوحدات المضافة للمخزون',
  'Average days to receive': 'متوسط أيام الاستلام',
  'Overdue orders': 'طلبات متأخرة',
  'All time': 'كل الفترات',
  Payments: 'المدفوعات',
  Date: 'التاريخ',
  Order: 'الطلب',
  Type: 'النوع',
  Amount: 'المبلغ',
  'Total Payments': 'المستحق',
  Reference: 'مرجع العملية',
  Note: 'ملاحظة',
  Files: 'الملفات',
  By: 'سجّلها',
  Variant: 'النوع',
  'VAT %': 'ض.ق.م %',
  'Buying total': 'إجمالي الشراء',
  'Selling total': 'إجمالي البيع',
};
const arabic = (s: string): string => {
  const cur = /^(.+) \(([A-Z]{3})\)$/.exec(s);
  return cur ? `${arabic(cur[1])} (${ltr(cur[2])})` : (AR[s] ?? ltr(s));
};

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: DEFAULT_TIMEZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
/** 29/12/2026 10:20 */
const time = (v: string | Date): string =>
  clock.format(new Date(v)).replace(',', '');
const day = (v: string): string => time(v).slice(0, 10);

const count = (n: number): string => ltr(n.toLocaleString('en-US'));
const money = (v: string | number, currency: string): string =>
  ltr(
    `${currency} ${Number(v).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`,
  );
const percent = (v: number): string => ltr(`${Number(v.toFixed(2))}%`);
const share = (got: number, of: number): string =>
  ltr(
    `${got.toLocaleString('en-US')} / ${of.toLocaleString('en-US')}` +
      (of > 0 ? ` (${Math.min(100, Math.round((got / of) * 100))}%)` : ''),
  );
const muted = (t: string): Line => ({ t, muted: true });
const seen = (v: string | null | undefined): v is string => !!v && v !== HIDDEN;

/** The merchant the whole order is for, or us. */
export function clientOf(d: PurchaseOrderDetailModel): string {
  const owners = new Set(d.items.map((i) => i.skuOwner));
  const [only] = owners;
  return owners.size === 1 && only ? only : BRAND;
}

/** Deliveries oldest first, each with what had arrived by then. */
export function deliveryLog(d: PurchaseOrderDetailModel): Array<{
  at: string;
  qty: number;
  running: number;
  full: boolean;
  by: string | null;
  lines: Array<{ skuCode: string; productName: string; qty: number }>;
}> {
  const target = d.order.orderedQty;
  let sum = 0;
  return d.deliveries
    .slice()
    .sort(
      (a, b) =>
        a.receivedAt.localeCompare(b.receivedAt) || Number(a.id) - Number(b.id),
    )
    .map((x) => {
      const qty = x.lines.reduce((a, l) => a + l.qty, 0);
      sum += qty;
      return {
        at: x.receivedAt,
        qty,
        running: target > 0 ? Math.min(sum, target) : sum,
        full: target > 0 && sum >= target,
        by: x.by,
        lines: x.lines.filter((l) => l.qty > 0),
      };
    });
}

/** Payments oldest first, each with what was still owed after it. */
export function paymentLog(d: PurchaseOrderDetailModel): Array<{
  id: string;
  at: string;
  amount: string;
  left: string;
  reference: string | null;
  by: string | null;
  note: string | null;
}> {
  let left = Math.round(Number(d.order.owed ?? 0) * 100);
  return d.payments
    .filter((p) => !p.voidedAt && p.kind === 'paid')
    .sort(
      (a, b) => a.paidAt.localeCompare(b.paidAt) || Number(a.id) - Number(b.id),
    )
    .map((p) => {
      left -= Math.round(Number(p.amount) * 100);
      return {
        id: p.id,
        at: p.paidAt,
        amount: p.amount,
        left: (left / 100).toFixed(2),
        reference: p.reference,
        by: p.by,
        note: p.note,
      };
    });
}

/** When the payment became what it is now. */
export function paidWhen(d: PurchaseOrderDetailModel): string | null {
  const live = d.payments.filter((p) => !p.voidedAt);
  const last = (kind: string): string | null =>
    live
      .filter((p) => p.kind === kind)
      .map((p) => p.paidAt)
      .sort()
      .pop() ?? null;
  if (d.order.paymentState === 'unset') return null;
  return d.order.paymentState === 'paid'
    ? last('paid')
    : (last('credit') ?? last('paid'));
}

type Copy = 'order' | 'company' | 'supplier';

type WalletArgs = [
  orders: AsyncIterable<PurchaseOrderDetailModel[]>,
  total: number,
  copy: 'company' | 'supplier',
  bookOf: (page: PurchaseOrderDetailModel[]) => Promise<PaperBook>,
  caps: PurchaseCaps,
  note?: string,
];

@Injectable()
export class PurchasePapers {
  /** Every paper leaves through here. */
  save(paper: Paper): Promise<Buffer> {
    return paper.save();
  }

  // ── Order ─────────────────────────────────────────────────────────────────

  async order(
    d: PurchaseOrderDetailModel,
    book: PaperBook,
    caps: PurchaseCaps,
  ): Promise<Buffer> {
    return this.save(await this.drawOrder(d, book, caps));
  }

  private async drawOrder(
    d: PurchaseOrderDetailModel,
    book: PaperBook,
    caps: PurchaseCaps,
  ): Promise<Paper> {
    const paper = PurchasePapers.arabic(
      'سجل طلب التوريد',
      d.order.ref,
      `${ltr(`${d.order.ref} · ${BRAND}`)} — سجل بيانات الطلب. سري.`,
    );
    await this.body(paper, d, book, caps, 'order');
    return paper;
  }

  /** One order a page: the supplier's own copy, or the company's full record. */
  async wallet(...a: WalletArgs): Promise<Buffer> {
    return this.save(await this.drawWallet(...a));
  }

  private async drawWallet(
    ...[orders, total, copy, bookOf, caps, note]: WalletArgs
  ): Promise<Paper> {
    const name =
      copy === 'supplier' ? 'كشف التوريد — نسخة المورّد' : 'سجل الطلبات الكامل';
    const paper = PurchasePapers.arabic(
      name,
      `${count(total)} طلب`,
      `${ltr(BRAND)} — ${name}. سري.${note ? ` ${note}` : ''}`,
      { compact: true },
    );
    let first = true;
    for await (const page of orders) {
      const book = await bookOf(page);
      for (const d of page) {
        if (!first) paper.newPage();
        first = false;
        paper.band(d.order.ref, day(d.order.createdAt));
        await this.body(paper, d, book, caps, copy);
        await paper.pause();
      }
    }
    if (first) paper.note('لا توجد طلبات', '');
    return paper;
  }

  private static arabic(
    name: string,
    ref: string,
    footer: string,
    o: { compact?: boolean; landscape?: boolean } = {},
  ): Paper {
    return new Paper({
      rtl: true,
      name,
      ref,
      issued: `تاريخ الإصدار ${ltr(time(new Date()))}`,
      footer: {
        text: footer,
        page: (n, of) => `صفحة ${ltr(n)} من ${ltr(of)}`,
      },
      ...o,
    });
  }

  private async body(
    p: Paper,
    d: PurchaseOrderDetailModel,
    book: PaperBook,
    caps: PurchaseCaps,
    copy: Copy,
  ): Promise<void> {
    const o = d.order;
    const cur = o.currencyCode;
    const theirs = copy === 'supplier';
    const costs = caps.costs;
    const vat = Number(o.taxTotal ?? 0);
    const vatShare =
      vat > 0 && Number(o.buyingTotal) > 0
        ? ` (${percent((vat / Number(o.buyingTotal)) * 100)})`
        : '';
    const place = (id: number | null): string => {
      const c = id === null ? undefined : book.countries.get(id);
      return c ? c.nameAr || c.nameEn : NONE;
    };

    // 01
    p.section('01', 'الأطراف');
    p.parties([
      ...(theirs
        ? []
        : [
            {
              role: 'العميل',
              name: ltr(clientOf(d)),
              lines: o.toCountryId ? [`الدولة: ${place(o.toCountryId)}`] : [],
            },
          ]),
      {
        role: 'المورّد',
        name: ltr(d.supplier?.name ?? 'غير محدد'),
        lines: PurchasePapers.supplier(d.supplier, copy === 'order'),
      },
    ]);

    // 02
    const when = paidWhen(d);
    const from =
      place(o.fromCountryId) + (o.fromCity ? ` - ${o.fromCity}` : '');
    p.section('02', 'بيانات الطلب');
    p.facts([
      ['رقم الطلب', ltr(o.ref)],
      ['تاريخ الإنشاء', ltr(time(o.createdAt))],
      ...(copy === 'order'
        ? ([['الحالة', STATUS[o.status]]] as Array<[string, Line]>)
        : []),
      ...(copy === 'order' && o.deadline
        ? ([
            ['الموعد النهائي', ltr(o.deadline.split('-').reverse().join('/'))],
          ] as Array<[string, Line]>)
        : []),
      ['طريقة الشحن', o.transport ? TRANSPORT[o.transport] : NONE],
      ['المسار', `${from}  «  ${place(o.toCountryId)}`],
      [
        'العملة',
        cur === 'USD'
          ? ltr(cur)
          : [
              ltr(cur),
              {
                t: ` · سعر الصرف ${ltr(Number(o.exchangeRate))} مقابل الدولار`,
                muted: true,
              },
            ],
      ],
      [
        'سداد المورّد',
        [
          { t: `\u00a0${PAYMENT[o.paymentState]}\u00a0`, boxed: true },
          ...(when ? [{ t: `  بتاريخ ${ltr(time(when))}`, muted: true }] : []),
        ],
      ],
      ['الوحدات (المستلمة / المستهدفة)', share(o.receivedQty, o.orderedQty)],
      ...(o.deliveryFees !== null && Number(o.deliveryFees) > 0
        ? ([['رسوم التوصيل', money(o.deliveryFees, cur)]] as Array<
            [string, Line]
          >)
        : []),
      ...(copy === 'order' && o.codes.length > 0
        ? ([['الأكواد', ltr(o.codes.join('   ·   '))]] as Array<[string, Line]>)
        : []),
      ...(!theirs && o.note
        ? ([['ملاحظة', o.note.replace(/\s+/g, ' ')]] as Array<[string, Line]>)
        : []),
    ]);

    // 03
    p.section('03', `المنتجات (${count(d.items.length)})`);
    await this.products(p, d, book, costs, theirs);

    // 04
    const sum: SummaryCell[] = [];
    const box = (
      label: string,
      v: string | null,
      o2: Partial<SummaryCell> = {},
    ): void => {
      if (v !== null) sum.push({ label, value: money(v, cur), ...o2 });
    };
    const state: SummaryCell = {
      label: theirs ? 'حالة السداد' : 'سداد المورّد',
      value: PAYMENT[o.paymentState],
      words: true,
    };
    if (theirs) {
      box('إجمالي الشراء (بدون ضريبة)', o.buyingTotal);
      box(`ضريبة القيمة المضافة${vatShare}`, o.taxTotal);
      box('رسوم التوصيل', o.deliveryFees);
      box('المستحق (شامل الضريبة + رسوم التوصيل)', o.owed);
      box('المدفوع', o.paid);
      box('المتبقي', o.remaining);
      sum.push(state, {
        label: 'تاريخ السداد',
        value: when ? ltr(day(when)) : NONE,
        words: true,
      });
    } else {
      box('قيمة الطلب', o.sellingTotal);
      box('المدفوع للمورّد', o.paid);
      box('المتبقي للمورّد', o.remaining);
      box('إجمالي المورّد (الشراء بدون ضريبة)', o.buyingTotal);
      box('هامش الربح', o.margin);
      sum.push(state);
      box(`ضريبة القيمة المضافة${vatShare}`, o.taxTotal);
      box('المستحق للمورّد (شامل الضريبة + رسوم التوصيل)', o.owed);
      box('رسوم توصيل المورّد (تخصم من الهامش)', o.deliveryFees);
    }
    p.section('04', 'الملخص المالي');
    p.summary(sum);

    // 05, once the payment is set.
    const paid = caps.payments && o.counted;
    if (paid) await this.payments(p, d);

    // 06
    await this.deliveries(p, d, book, paid ? '06' : '05');
  }

  /** `bank` = the paper someone pays from. A hidden value is left out. */
  private static supplier(
    s: PurchaseSupplierModel | null,
    bank: boolean,
  ): Line[] {
    if (!s) return [];
    const rows: Array<[string, string | null]> = [
      ['الهاتف', s.phone],
      ['البريد', s.email],
      ...(bank
        ? ([
            ['البنك', s.bank.bankName],
            ['الحساب', s.bank.accountName],
            ['الرقم', s.bank.accountNumber],
          ] as Array<[string, string | null]>)
        : []),
    ];
    return [
      ...rows.flatMap(([k, v]) => (seen(v) ? [`${k}: ${ltr(v)}`] : [])),
      ...(bank && seen(s.bank.swift) ? [ltr(`SWIFT: ${s.bank.swift}`)] : []),
      ...(bank && seen(s.bank.iban) ? [ltr(`IBAN: ${s.bank.iban}`)] : []),
    ];
  }

  private async products(
    p: Paper,
    d: PurchaseOrderDetailModel,
    book: PaperBook,
    costs: boolean,
    theirs: boolean,
  ): Promise<void> {
    const o = d.order;
    const cur = o.currencyCode;
    const vat = Number(o.taxTotal ?? 0);
    const cols: GridColumn[] = [
      { label: '#', width: 4 },
      { label: 'المنتج' },
      { label: 'الكود', width: 12 },
      { label: theirs ? 'الكمية' : 'مطلوب', width: 11, align: 'end' },
      ...(theirs
        ? []
        : [{ label: 'المستلم', width: 10, align: 'end' } as GridColumn]),
      ...(costs
        ? ([
            { label: 'الشراء / وحدة', width: 12, align: 'end' },
            { label: 'ض.ق.م', width: 10, align: 'end' },
          ] as GridColumn[])
        : []),
      ...(theirs
        ? []
        : [{ label: 'البيع / وحدة', width: 11, align: 'end' } as GridColumn]),
      ...(theirs && !costs
        ? []
        : [{ label: 'الإجمالي', width: 13, align: 'end' } as GridColumn]),
    ];
    const rows = d.items.map((i, n): GridCell[] => {
      const name = ltr(book.titles.get(i.productId) ?? i.productName);
      const taxed = Number(i.taxPercent ?? 0) > 0;
      return [
        muted(ltr(n + 1)),
        i.skuVariant ? { lines: [name, muted(ltr(i.skuVariant))] } : name,
        ltr(i.skuCode),
        `${count(i.qty)} وحدة`,
        ...(theirs ? [] : [count(i.receivedQty)]),
        ...(costs
          ? [
              money(i.buying!, i.buyingCurrency),
              taxed
                ? {
                    lines: [
                      percent(Number(i.taxPercent)),
                      muted(money(i.taxTotal!, cur)),
                    ],
                  }
                : muted(NONE),
            ]
          : []),
        ...(theirs ? [] : [money(i.selling, i.sellingCurrency)]),
        ...(theirs
          ? costs
            ? [money(Number(i.buyingTotal) + Number(i.taxTotal), cur)]
            : []
          : [money(i.sellingTotal, cur)]),
      ];
    });
    const foot: GridFoot[] = [
      {
        span: 3,
        cells: [
          'الإجماليات',
          count(o.orderedQty),
          ...(theirs ? [] : [count(o.receivedQty)]),
          ...(costs
            ? [money(o.buyingTotal!, cur), vat > 0 ? money(vat, cur) : NONE]
            : []),
          ...(theirs ? [] : [null]),
          ...(theirs
            ? costs
              ? [money(Number(o.buyingTotal) + vat, cur)]
              : []
            : [money(o.sellingTotal, cur)]),
        ],
      },
    ];
    if (theirs && costs && Number(o.deliveryFees) > 0) {
      const span = cols.length - 1;
      foot.push(
        { span, cells: ['رسوم التوصيل', money(o.deliveryFees!, cur)] },
        {
          span,
          cells: [
            'الإجمالي شامل رسوم التوصيل',
            money(Number(o.buyingTotal) + vat + Number(o.deliveryFees), cur),
          ],
        },
      );
    }
    await p.grid(cols, rows, {
      foot,
      empty: 'لا توجد منتجات في هذا الطلب.',
    });
  }

  private async payments(p: Paper, d: PurchaseOrderDetailModel): Promise<void> {
    const cur = d.order.currencyCode;
    const log = paymentLog(d);
    p.section('05', `سجل مدفوعات المورّد (${count(log.length)})`);
    await p.grid(
      [
        { label: '#', width: 4 },
        { label: 'التاريخ', width: 16 },
        { label: 'المبلغ', width: 15, align: 'end' },
        { label: 'المتبقي بعد', width: 17, align: 'end' },
        { label: 'مرجع العملية', width: 17 },
        { label: 'سجّلها', width: 14 },
        { label: 'ملاحظة' },
      ],
      log.map((x, i) => [
        muted(ltr(i + 1)),
        ltr(time(x.at)),
        money(x.amount, cur),
        money(x.left, cur),
        x.reference ? ltr(x.reference) : NONE,
        ltr(x.by ?? 'النظام'),
        muted(x.note ?? NONE),
      ]),
      {
        empty: 'لا توجد مدفوعات مسجلة.',
        foot: [
          {
            span: 2,
            cells: [
              'إجمالي المدفوع',
              money(d.order.paid ?? 0, cur),
              `${money(d.order.remaining ?? 0, cur)} متبقٍ`,
              null,
              null,
              null,
            ],
          },
        ],
      },
    );
  }

  private async deliveries(
    p: Paper,
    d: PurchaseOrderDetailModel,
    book: PaperBook,
    no: string,
  ): Promise<void> {
    const { orderedQty: target, receivedQty: got } = d.order;
    const log = deliveryLog(d);
    const nameOf = new Map(
      d.items.map((i) => [i.skuCode, book.titles.get(i.productId)]),
    );
    p.section(no, `سجل التسليم (${count(log.length)} عملية تسليم)`);
    await p.grid(
      [
        { label: '#', width: 4 },
        { label: 'تاريخ التسليم', width: 18 },
        { label: 'النوع', width: 11 },
        { label: 'البضاعة المستلمة' },
        { label: 'الإجمالي المستلم', width: 18, align: 'end' },
        { label: 'استلمها', width: 14 },
      ],
      log.map((x, i) => {
        const what = x.lines
          .slice(0, 3)
          .map(
            (l) =>
              `${count(l.qty)} × ${ltr(nameOf.get(l.skuCode) ?? l.productName)}`,
          )
          .join('، ');
        const more = x.lines.length - 3;
        return [
          muted(ltr(i + 1)),
          ltr(time(x.at)),
          x.full ? 'تسليم كامل' : 'تسليم جزئي',
          `تم استلام ${count(x.qty)} وحدة — ${what}` +
            (more > 0 ? ` + ${count(more)} أصناف أخرى` : ''),
          share(x.running, target),
          ltr(x.by ?? 'النظام'),
        ];
      }),
      {
        empty: 'لم يتم استلام أي بضاعة بعد.',
        foot: [
          {
            span: 4,
            cells: [
              'إجمالي المستلم',
              share(got, target),
              target > 0 && got >= target
                ? 'اكتمل التسليم'
                : `${count(Math.max(0, target - got))} وحدة متبقية`,
            ],
          },
        ],
      },
    );
  }

  // ── Manifest ──────────────────────────────────────────────────────────────

  /** What travels, for the courier and the receiver to sign: no prices. */
  async manifest(m: {
    ref: string;
    client: string;
    country: string | null;
    station: string | null;
    codes: string[];
    lines: ManifestLine[];
  }): Promise<Buffer> {
    const units = (n: number): string => `${count(n)} units`;
    const sum = (k: 'cartons' | 'qty' | 'received'): number =>
      m.lines.reduce((a, l) => a + (l[k] ?? 0), 0);
    const cartons = sum('cartons') > 0;
    const p = new Paper({
      rtl: false,
      name: 'Shipping Manifest',
      ref: m.ref,
      issued: `Issued ${time(new Date())}`,
    });
    p.section('01', 'Parties');
    p.parties([
      {
        role: 'Client',
        name: m.client,
        lines: m.country ? [`Country: ${m.country}`] : [],
      },
      { role: 'Arrival Station', name: m.station ?? NONE, lines: [] },
    ]);
    if (m.codes.length > 0) p.note('Codes:', m.codes.join('   ·   '));
    p.section('02', `Products (${m.lines.length})`);
    const c = (label: string, width: number): GridColumn => ({
      label,
      width,
      align: 'center',
    });
    await p.grid(
      [
        { label: '#', width: 5 },
        { label: 'Product' },
        ...(cartons ? [c('No. of Cartons', 14)] : []),
        c('Shipping', 15),
        c('Received', 15),
        c('Receiving Date', 16),
      ],
      m.lines.map((l, i) => [
        muted(String(i + 1)),
        l.product,
        ...(cartons ? [l.cartons ? count(l.cartons) : null] : []),
        units(l.qty),
        l.received > 0 ? units(l.received) : null,
        l.received > 0 && l.receivedAt ? day(l.receivedAt) : null,
      ]),
      {
        zebra: false,
        foot: [
          {
            span: 2,
            cells: [
              'Totals',
              ...(cartons ? [count(sum('cartons'))] : []),
              units(sum('qty')),
              sum('received') > 0 ? units(sum('received')) : null,
              null,
            ],
          },
        ],
      },
    );
    p.signatures(
      `Company Signature: ${BRAND}`,
      'Agent Signature: .......................',
      'Receiving Employee Signature: ..........',
    );
    return this.save(p);
  }

  // ── Lists ─────────────────────────────────────────────────────────────────

  async list(d: ListPaper): Promise<Buffer> {
    return this.save(await this.drawList(d));
  }

  private async drawList(d: ListPaper): Promise<Paper> {
    const name = arabic(d.title);
    const p = PurchasePapers.arabic(
      name,
      d.tables.length === 1 ? `${count(d.tables[0].rows.length)} سجل` : name,
      `${ltr(BRAND)} — ${name}. سري.`,
      {
        compact: true,
        landscape: d.tables.some((t) => t.columns.length > 8),
      },
    );
    let n = 1;
    const next = (): string => String(n++).padStart(2, '0');
    p.section(next(), 'البيانات');
    p.facts([
      ['الفترة', arabic(d.window)],
      ...d.facts.map(([k, v]): [string, Line] => [arabic(k), ltr(v)]),
      ...(d.note ? ([['ملاحظة', d.note]] as Array<[string, Line]>) : []),
    ]);
    for (const t of d.tables) {
      p.section(next(), `${arabic(t.name)} (${count(t.rows.length)})`);
      if (t.cut)
        p.note(
          'ملاحظة:',
          `أول ${count(t.rows.length)} صف. القائمة كاملة في Excel.`,
        );
      await p.grid(
        t.columns.map((c) => ({
          label: arabic(c.label),
          align: c.end ? 'end' : 'start',
        })),
        t.rows.map((r) =>
          r.map((v, i) =>
            v === null || v === ''
              ? null
              : typeof v === 'number'
                ? // 1246 is an ID, 1,246 a count.
                  t.columns[i].label === 'ID'
                  ? ltr(v)
                  : count(v)
                : t.columns[i].words
                  ? arabic(v)
                  : ltr(v),
          ),
        ),
        { empty: 'لا توجد بيانات.', foot: PurchasePapers.totals(t) },
      );
    }
    return p;
  }

  private static totals(t: ListPaper['tables'][number]): GridFoot[] {
    const first = t.columns.findIndex((c) => c.sum);
    if (first < 1) return [];
    const sum = (i: number): string => {
      const cents = t.rows.reduce(
        (a, r, n) =>
          t.uncounted?.has(n)
            ? a
            : a + Math.round(Number(String(r[i] ?? 0).replace(/,/g, '')) * 100),
        0,
      );
      return ltr(
        (cents / 100).toLocaleString('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
      );
    };
    return [
      {
        span: first,
        cells: [
          'الإجمالي',
          ...t.columns
            .slice(first)
            .map((c, n) => (c.sum ? sum(first + n) : null)),
        ],
      },
    ];
  }
}
