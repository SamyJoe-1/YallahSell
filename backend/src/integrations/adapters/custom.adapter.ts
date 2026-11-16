/**
 * CUSTOM PLATFORM → canonical, through the merchant's stored mapping.
 *
 * This is the adapter the whole `MappingDocument` design exists for: the
 * merchant's payload names the fields whatever he named them, and the mapping
 * (OUR canonical key → HIS parameter, validated in `integration-keys.ts`) is
 * what translates. `invertMapping` gives theirs→ours once per delivery; the
 * line-item map is applied PER item so a top-level field named `qty` cannot
 * capture a line's quantity.
 *
 * Mirrors the old `IntegrationIngestService.fromCustom`.
 *
 * PROVENANCE:
 *   storeUrl    — a mapped `Store` value if he sends one, else the connection's
 *                 configured platform URL.
 *   utmSource   — none; a custom platform has no standard campaign field.
 *   externalRef — the mapped `Reference`.
 */
import { cleanPhone, num, str, type CanonicalOrder } from './canonical-order';
import { invertMapping, type MappingDocument } from '../integration-keys';

export interface CustomAdapterConfig {
  document: MappingDocument;
  /** `IntegrationCustom.platformUrl`. */
  platformUrl: string | null;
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

export function customAdapter(
  body: Record<string, any>,
  cfg: CustomAdapterConfig,
): CanonicalOrder {
  const { fields, products } = invertMapping(cfg.document);

  const read = (ourKey: string): unknown => {
    for (const [theirParam, mapped] of fields) {
      if (mapped === ourKey) return body[theirParam];
    }
    return undefined;
  };
  const param = (ourKey: string): string | null => {
    for (const [theirParam, mapped] of products) {
      if (mapped === ourKey) return theirParam;
    }
    return null;
  };

  const rawLines: any[] = Array.isArray(body.products)
    ? body.products
    : Array.isArray(body.Products)
      ? body.Products
      : Array.isArray(body.items)
        ? body.items
        : [];

  const skuParam = param('SKU');
  const qtyParam = param('Pieces');
  const priceParam = param('Price');

  // Everything he mapped that is not one of our canonical slots rides along
  // under his own naming — the old controller's trailing `$other` loop.
  const extras: Record<string, string> = {};
  for (const [theirParam, ourKey] of fields) {
    if (CANONICAL_TOP.has(ourKey)) continue;
    const v = str(body[theirParam]);
    if (v) extras[ourKey] = v;
  }

  const storeFromBody = str(read('Store'));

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
      sku: skuParam ? str(li?.[skuParam]) : null,
      quantity: qtyParam
        ? Number.isInteger(li?.[qtyParam]) && li[qtyParam] > 0
          ? li[qtyParam]
          : 1
        : 1,
      unitPrice: priceParam ? num(li?.[priceParam]) : null,
    })),
    provenance: {
      source: 'custom',
      storeUrl: storeFromBody ?? str(cfg.platformUrl),
      utmSource: null,
      externalRef: str(read('Reference')),
    },
    extras,
  };
}
