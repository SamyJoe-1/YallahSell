import type { ExportSheet } from '../admin/admin.export.service';
import { DEFAULT_TIMEZONE } from '../common/datetime/country-timezone';
import {
  clientOf,
  deliveryLog,
  paidWhen,
  paymentLog,
} from './paper/purchase-papers';
import type { PurchaseCaps } from './purchases.access';
import type {
  PurchaseCountryModel,
  PurchaseOrderDetailModel,
  PurchaseOrderRowModel,
} from './purchases.models';
import { cairoDay } from './purchases.time';

/**
 * The tables of the exports. Excel is columns and rows, nothing else: one kind
 * of record per tab, one record per row, one value per cell. The PDF papers are
 * a different thing and are drawn in `paper/`.
 */

export type Cell = string | number | null;
export interface Col {
  key: string;
  label: string;
  /** `number` is money and is added up, `int` a count. Default: text. */
  type?: 'number' | 'int';
  /** A price per unit, a rate or a percentage: adding it up means nothing. */
  unit?: true;
  /** The values are our own words (a status), not a name or a code. */
  words?: true;
  /** Too much for a printed page: Excel only. */
  excel?: true;
}
export interface Table {
  name: string;
  columns: Col[];
  /** False when the rows do not add up: mixed currencies, or the same money
   *  listed twice. The table then ends without its Total row. */
  totals?: boolean;
  rows: Record<string, Cell>[];
  /** Rows that are records only: listed, never added up. */
  uncounted?: ReadonlySet<number>;
  /** Only rows holding this value are added up. */
  sumIf?: { key: string; value: string };
}
export type ExcelTable = ExportSheet & { rows: Record<string, Cell>[] };

export const STATUS: Record<string, string> = {
  pending: 'Pending',
  payment_approval: 'Payment Approval',
  processing: 'Processing',
  finished: 'Finished',
  cancelled: 'Cancelled',
};
const PAYMENT: Record<string, string> = {
  unset: 'Unset',
  credit: 'Credit',
  paid: 'Paid',
};
const TRANSPORT: Record<string, string> = {
  air: 'Air',
  sea: 'Sea',
  land: 'Land',
};

export const oneOf = (values: string[]): boolean => new Set(values).size <= 1;
/** Numbers in the sheet stay numbers; hidden ones stay empty. */
export const num = (v: string | null): number | null =>
  v === null ? null : Number(v);
const day = (iso: string | null): string =>
  iso ? cairoDay(new Date(iso)) : '';
/** 2026-12-29 10:20 in Cairo: text that sorts by itself. */
const time = (iso: string | null): string =>
  iso
    ? new Date(iso)
        .toLocaleString('sv-SE', { timeZone: DEFAULT_TIMEZONE })
        .slice(0, 16)
    : '';
const money = (key: string, label: string): Col => ({
  key,
  label,
  type: 'number',
});

/** The table as the shared Excel service takes it. */
export function toExcel(t: Table): ExcelTable {
  const gated = (t.uncounted?.size ?? 0) > 0;
  const sumIf = gated ? { key: 'counted', value: 'Yes' } : t.sumIf;
  const rows: Record<string, Cell>[] = gated
    ? t.rows.map((r, i) => ({
        ...r,
        counted: t.uncounted!.has(i) ? 'No' : 'Yes',
      }))
    : t.rows;
  const columns: Col[] = gated
    ? [...t.columns, { key: 'counted', label: 'Counted', words: true }]
    : t.columns;
  return {
    name: t.name,
    columns: columns.map((c) => {
      const adds = c.type === 'number' && !c.unit && t.totals !== false;
      const longest = rows.reduce(
        (a, r) => Math.max(a, String(r[c.key] ?? '').length),
        c.label.length,
      );
      return {
        key: c.key,
        label: c.label,
        width: Math.min(45, Math.max(10, longest + 4)),
        type: c.type === 'number' ? (adds ? 'number' : 'plain') : c.type,
        ...(adds && sumIf ? { sumIf } : {}),
        ...(c.words ? { filter: true } : {}),
      };
    }),
    rows,
  };
}

/** One row per order. */
export function orderTable(
  rows: PurchaseOrderRowModel[],
  o: {
    caps: PurchaseCaps;
    countries: Map<number, PurchaseCountryModel>;
    /** One supplier's own list: what we sell for is not his business. */
    theirs?: boolean;
    /** The same orders in full: adds the supplier's contact and the client. */
    details?: PurchaseOrderDetailModel[];
    /** Where to pay, on the export of a single order. */
    bank?: boolean;
  },
): Table {
  const { caps, theirs, details, bank } = o;
  const only = (key: string, label: string): Col => ({
    key,
    label,
    excel: true,
  });
  const place = (id: number | null): string | null =>
    id === null ? null : (o.countries.get(id)?.nameEn ?? null);
  return {
    name: 'Orders',
    totals: oneOf(rows.filter((r) => r.counted).map((r) => r.currencyCode)),
    uncounted: new Set(rows.flatMap((r, i) => (r.counted ? [] : [i]))),
    columns: [
      { key: 'ref', label: 'ID' },
      { key: 'supplier', label: 'Supplier' },
      ...(details
        ? [only('phone', 'Supplier phone'), only('email', 'Supplier email')]
        : []),
      ...(details && !theirs ? [only('client', 'Client')] : []),
      { key: 'status', label: 'Status', words: true },
      { key: 'payment', label: 'Payment', words: true },
      ...(details ? [only('paidOn', 'Payment date')] : []),
      { key: 'product', label: 'Product' },
      { key: 'sku', label: 'SKU' },
      { key: 'qty', label: 'Qty', type: 'int' },
      { key: 'received', label: 'Received', type: 'int' },
      ...(theirs ? [] : [money('selling', 'Selling')]),
      ...(caps.costs
        ? [
            money('buying', 'Buying'),
            money('tax', 'VAT'),
            money('fees', 'Delivery fees'),
            theirs
              ? money('owed', 'Total Payments')
              : { ...money('owed', 'Total Payments'), excel: true as const },
            ...(theirs ? [] : [money('margin', 'Margin')]),
          ]
        : []),
      ...(caps.payments
        ? [money('paid', 'Paid'), money('left', 'Credit')]
        : []),
      { key: 'currency', label: 'Currency' },
      { ...money('rate', 'Rate to USD'), unit: true, excel: true },
      only('from', 'From'),
      only('city', 'City'),
      only('to', 'To'),
      only('transport', 'Shipping'),
      ...(theirs ? [] : [only('codes', 'Codes'), only('note', 'Note')]),
      ...(bank
        ? [
            only('bankName', 'Bank'),
            only('accountName', 'Account name'),
            only('accountNumber', 'Account number'),
            only('swift', 'SWIFT'),
            only('iban', 'IBAN'),
          ]
        : []),
      { key: 'deadline', label: 'Deadline' },
      { key: 'created', label: 'Created' },
      { key: 'finished', label: 'Finished' },
    ],
    rows: rows.map((r, i): Record<string, Cell> => {
      const d = details?.[i];
      return {
        ref: r.ref,
        supplier: r.supplierName,
        status: r.deleted ? 'Deleted' : STATUS[r.status],
        payment: PAYMENT[r.paymentState],
        product: r.firstProduct
          ? r.firstProduct +
            (r.productsCount > 1 ? ` +${r.productsCount - 1}` : '')
          : null,
        sku: r.firstSku,
        qty: r.orderedQty,
        received: r.receivedQty,
        selling: num(r.sellingTotal),
        buying: num(r.buyingTotal),
        tax: num(r.taxTotal),
        fees: num(r.deliveryFees),
        margin: num(r.margin),
        owed: num(r.owed),
        paid: num(r.paid),
        left: num(r.remaining),
        currency: r.currencyCode,
        rate: num(r.exchangeRate),
        from: place(r.fromCountryId),
        city: r.fromCity,
        to: place(r.toCountryId),
        transport: r.transport ? TRANSPORT[r.transport] : null,
        codes: r.codes.join(', '),
        note: r.note,
        deadline: r.deadline ?? '',
        created: day(r.createdAt),
        finished: day(r.finishedAt),
        ...(d
          ? {
              phone: d.supplier?.phone ?? null,
              email: d.supplier?.email ?? null,
              client: clientOf(d),
              paidOn: day(paidWhen(d)),
            }
          : {}),
        ...(d && bank ? { ...bankOf(d) } : {}),
      };
    }),
  };
}

const bankOf = (d: PurchaseOrderDetailModel): Record<string, Cell> => ({
  bankName: d.supplier?.bank.bankName ?? null,
  accountName: d.supplier?.bank.accountName ?? null,
  accountNumber: d.supplier?.bank.accountNumber ?? null,
  swift: d.supplier?.bank.swift ?? null,
  iban: d.supplier?.bank.iban ?? null,
});

/** One row per product of an order. */
export function itemTable(
  orders: PurchaseOrderDetailModel[],
  caps: PurchaseCaps,
  theirs = false,
): Table {
  return {
    name: 'Products',
    totals: oneOf(orders.map((d) => d.order.currencyCode)),
    columns: [
      { key: 'ref', label: 'Order' },
      { key: 'product', label: 'Product' },
      { key: 'variant', label: 'Variant' },
      { key: 'sku', label: 'SKU' },
      ...(theirs ? [] : [{ key: 'client', label: 'Client' }]),
      { key: 'qty', label: 'Qty', type: 'int' },
      { key: 'received', label: 'Received', type: 'int' },
      ...(caps.costs
        ? ([
            { ...money('buying', 'Buying / unit'), unit: true },
            { key: 'buyingCurrency', label: 'Buying currency' },
            money('buyingTotal', 'Buying total'),
            { ...money('taxPercent', 'VAT %'), unit: true },
            money('tax', 'VAT'),
            ...(theirs ? [money('total', 'Total')] : []),
          ] as Col[])
        : []),
      ...(theirs
        ? []
        : ([
            { ...money('selling', 'Selling / unit'), unit: true },
            { key: 'sellingCurrency', label: 'Selling currency' },
            money('sellingTotal', 'Selling total'),
            ...(caps.costs ? [money('margin', 'Margin')] : []),
          ] as Col[])),
      { key: 'currency', label: 'Currency' },
    ],
    rows: orders.flatMap((d) =>
      d.items.map((i) => ({
        ref: d.order.ref,
        product: i.productName,
        variant: i.skuVariant,
        sku: i.skuCode,
        client: i.skuOwner,
        qty: i.qty,
        received: i.receivedQty,
        buying: num(i.buying),
        buyingCurrency: i.buyingCurrency,
        buyingTotal: num(i.buyingTotal),
        taxPercent: num(i.taxPercent),
        tax: num(i.taxTotal),
        total:
          i.buyingTotal === null
            ? null
            : Math.round(
                (Number(i.buyingTotal) + Number(i.taxTotal ?? 0)) * 100,
              ) / 100,
        selling: num(i.selling),
        sellingCurrency: i.sellingCurrency,
        sellingTotal: num(i.sellingTotal),
        margin: num(i.margin),
        currency: d.order.currencyCode,
      })),
    ),
  };
}

/** One row per payment, oldest first inside an order. */
export function paymentTable(orders: PurchaseOrderDetailModel[]): Table {
  return {
    name: 'Payments',
    totals: oneOf(orders.map((d) => d.order.currencyCode)),
    // What was paid and what was put on credit are different things.
    sumIf: { key: 'kind', value: PAYMENT.paid },
    columns: [
      { key: 'ref', label: 'Order' },
      { key: 'supplier', label: 'Supplier' },
      { key: 'date', label: 'Date' },
      { key: 'kind', label: 'Type', words: true },
      money('amount', 'Amount'),
      { ...money('left', 'Left after'), unit: true },
      { key: 'currency', label: 'Currency' },
      { key: 'reference', label: 'Reference' },
      { key: 'note', label: 'Note' },
      { key: 'files', label: 'Files', type: 'int' },
      { key: 'by', label: 'By' },
    ],
    rows: orders
      .filter((d) => d.order.counted)
      .flatMap((d) => {
        const left = new Map(paymentLog(d).map((p) => [p.id, p.left]));
        return d.payments
          .filter((p) => !p.voidedAt)
          .sort(
            (a, b) =>
              a.paidAt.localeCompare(b.paidAt) || Number(a.id) - Number(b.id),
          )
          .map((p) => ({
            ref: p.orderRef,
            supplier: p.supplierName,
            date: time(p.paidAt),
            kind: PAYMENT[p.kind],
            amount: num(p.amount),
            left: num(left.get(p.id) ?? null),
            currency: p.currencyCode,
            reference: p.reference,
            note: p.note,
            files: p.files.length,
            by: p.by,
          }));
      }),
  };
}

/** One row per product of a delivery. */
export function deliveryTable(orders: PurchaseOrderDetailModel[]): Table {
  return {
    name: 'Deliveries',
    columns: [
      { key: 'ref', label: 'Order' },
      { key: 'date', label: 'Date' },
      { key: 'type', label: 'Type', words: true },
      { key: 'product', label: 'Product' },
      { key: 'sku', label: 'SKU' },
      { key: 'qty', label: 'Qty', type: 'int' },
      { key: 'running', label: 'Order received', type: 'int' },
      { key: 'ordered', label: 'Order qty', type: 'int' },
      { key: 'by', label: 'By' },
    ],
    rows: orders.flatMap((d) =>
      deliveryLog(d).flatMap((x) =>
        x.lines.map((l) => ({
          ref: d.order.ref,
          date: time(x.at),
          type: x.full ? 'Full' : 'Partial',
          product: l.productName,
          sku: l.skuCode,
          qty: l.qty,
          running: x.running,
          ordered: d.order.orderedQty,
          by: x.by,
        })),
      ),
    ),
  };
}
