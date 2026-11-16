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
  'National Address',
  'Note',
  'COD Amount',
]);

/** A positive integer piece count, or 0 when the cell is blank / not one. */
function parsePieces(v: unknown): number {
  if (typeof v === 'number') {
    return Number.isInteger(v) && v > 0 && v < 100_000 ? v : 0;
  }
  const s = String(v ?? '').trim();
  if (!/^\d+$/.test(s)) return 0;
  const n = Number(s);
  return n > 0 && n < 100_000 ? n : 0;
}

/**
 * Read a column by its mapped name. Exact match first, then trimmed and
 * case-insensitive — the same rule `unmappedColumns` uses to accept the
 * mapping, so a mapping that passes the preflight always reads its cell.
 */
export function cellByColumn(
  rec: Record<string, any> | null | undefined,
  col: string,
): any {
  if (!rec) return undefined;
  if (Object.prototype.hasOwnProperty.call(rec, col)) return rec[col];
  const want = col.trim().toLowerCase();
  for (const k of Object.keys(rec)) {
    if (k.trim().toLowerCase() === want) return rec[k];
  }
  return undefined;
}

export function sheetAdapter(
  record: Record<string, any>,
  cfg: SheetAdapterConfig,
): CanonicalOrder {
  const { fields, products } = invertMapping(cfg.columnMapping);

  const read = (ourKey: string): unknown => {
    for (const [theirCol, mapped] of fields) {
      if (mapped === ourKey) return cellByColumn(record, theirCol);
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
    const v = str(cellByColumn(record, theirCol));
    if (v) extras[ourKey] = v;
  }

  return {
    clientName: str(read('Name')),
    phone: cleanPhone(read('Phone')),
    phoneCodeHint: null,
    city: str(read('City')),
    area: str(read('Area')),
    address: str(read('Address')),
    nationalAddress: str(read('National Address')),
    note: str(read('Note')),
    lat: null,
    lng: null,
    codAmount: num(read('COD Amount')),
    lines: rawLines.map((li) => ({
      sku: skuParam ? str(cellByColumn(li, skuParam)) : null,
      // Pieces is a REQUIRED line key. Sheet cells arrive as strings, so the
      // old `Number.isInteger(li[qtyParam])` was always false and every line
      // silently became qty 1 — a 3-piece row shipped as 1. Parse the string;
      // emit 0 (not a fallback of 1) when the mapped cell is missing or junk,
      // so the ingest required-field gate rejects the whole order to intake
      // instead of inventing a quantity. An unmapped Pieces column (legacy
      // mapping) keeps the old lenient default of 1.
      quantity: qtyParam ? parsePieces(cellByColumn(li, qtyParam)) : 1,
      unitPrice: priceParam ? num(cellByColumn(li, priceParam)) : null,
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
