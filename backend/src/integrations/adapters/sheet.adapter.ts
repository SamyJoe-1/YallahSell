/**
 * GOOGLE SHEET / EXCEL ROW → canonical, through the column mapping.
 *
 * A spreadsheet row is flat: one row is one line of one order. GROUPING rows
 * that belong to the same order (the same reference repeated per product) is
 * the POLLER's job — it is not built yet — and happens before this adapter,
 * which only ever sees a single already-grouped record shaped as
 * `{ <ourKey>: value, Products: [{ SKU, Pieces, Price }, …] }`.
 *
 * `columnMapping` is the same OUR-key → THEIR-column document as the custom
 * platform's (`IntegrationGoogleSheet.columnMapping`), so the read logic is
 * identical — the only difference is the input is one record, not an HTTP body.
 *
 * The interactive Excel importer does NOT come through here; it has its own
 * chunked path (`OrderImportService`) with a synchronous operator report.
 */
import {
  cleanPhone,
  num,
  str,
  type CanonicalOrder,
  type IntakeSource,
} from './canonical-order';
import { invertMapping, type MappingDocument } from '../integration-keys';

export interface SheetAdapterConfig {
  columnMapping: MappingDocument;
  /** Spreadsheet id + tab, or a filename — the sheet's identity for provenance. */
  sheetRef: string | null;
  source: Extract<IntakeSource, 'google_sheet' | 'excel'>;
}

const CANONICAL_TOP = new Set([
  'Reference',
  'Name',
  'Phone',
  'City',
  'Area',
  'Address',
  'COD Amount',
]);

export function sheetAdapter(
  record: Record<string, any>,
  cfg: SheetAdapterConfig,
): CanonicalOrder {
  const { fields, products } = invertMapping(cfg.columnMapping);

  const read = (ourKey: string): unknown => {
    for (const [theirCol, mapped] of fields) {
      if (mapped === ourKey) return record[theirCol];
    }
    return undefined;
  };
  const param = (ourKey: string): string | null => {
    for (const [theirCol, mapped] of products) {
      if (mapped === ourKey) return theirCol;
    }
    return null;
  };

  const rawLines: any[] = Array.isArray(record.Products)
    ? record.Products
    : Array.isArray(record.products)
      ? record.products
      : [record];

  const skuParam = param('SKU');
  const qtyParam = param('Pieces');
  const priceParam = param('Price');

  const extras: Record<string, string> = {};
  for (const [theirCol, ourKey] of fields) {
    if (CANONICAL_TOP.has(ourKey)) continue;
    const v = str(record[theirCol]);
    if (v) extras[ourKey] = v;
  }

  return {
    clientName: str(read('Name')),
    phone: cleanPhone(read('Phone')),
    phoneCodeHint: null,
    city: str(read('City')),
    area: str(read('Area')),
    address: str(read('Address')),
    nationalAddress: null,
    lat: null,
    lng: null,
    codAmount: num(read('COD Amount')),
    lines: rawLines.map((li) => ({
      sku: skuParam ? str(li?.[skuParam]) : null,
      quantity: qtyParam
        ? Number.isInteger(li?.[qtyParam]) && li[qtyParam] > 0
          ? li[qtyParam]
          : 1
        : 1,
      unitPrice: priceParam ? num(li?.[priceParam]) : null,
    })),
    provenance: {
      source: cfg.source,
      storeUrl: str(cfg.sheetRef),
      utmSource: null,
      externalRef: str(read('Reference')),
    },
    extras,
  };
}
