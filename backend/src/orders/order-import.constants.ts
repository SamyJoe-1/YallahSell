/**
 * The bulk-import contract: what a sheet may contain, what "open" means, and
 * why a row was thrown away.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ THIS FILE IS PURE
 * ═════════════════════════════════════════════════════════════════════════════
 * No Prisma, no injection, no I/O — because four very different things have to
 * agree with it and three of them run in different processes:
 *
 *   • the TEMPLATE the operator downloads          (excel-exporter)
 *   • the AUTO-MAPPER that guesses which of their columns is which  (frontend)
 *   • the VALIDATOR that decides a row's fate      (this module)
 *   • the SKIP REPORT they download afterwards     (excel-exporter)
 *
 * A second copy of the column list is how a template stops matching the parser
 * it was made for. There is one list, and it is here.
 */

import type { OrderStatus } from './order-status';

/* ══════════════════════════════════════════════════════════════════════════
 * 1. WHAT COUNTS AS AN OPEN ORDER
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * ▲ MUST MATCH the CASE expression of `orders.open_phone_key` in
 *   `029_order_import.sql`, EXACTLY.
 *
 * That column is a generated VIRTUAL column carrying the customer's phone only
 * while the order is open, and `idx_orders_open_phone` indexes it — MySQL has
 * no partial indexes, so this pair is how we build one. The duplicate
 * checkpoint reads the INDEX; this constant is what every other read path
 * builds its `IN` list from.
 *
 * A mismatch between the two does NOT throw. It silently under- or
 * over-reports duplicates, which is the worst failure mode available: the
 * import looks like it worked. If you change one, change the other, and
 * remember that changing the SQL side means re-ALTERing the index on a table
 * heading for 30M rows.
 *
 * The set is deliberately wider than "pending / processing / waiting to ship":
 * an order out with a driver is very much a live engagement with that customer,
 * and a second parcel to the same door is precisely what this catches. `delayed`
 * (a call-centre callback, added in 062_open_phone_key_delayed.sql) is treated
 * exactly like `processing` here for the same reason: the customer WAS reached
 * and the order is still very much alive, just parked for a callback date.
 */
export const OPEN_STATUSES: readonly OrderStatus[] = [
  'pending',
  'processing',
  'delayed',
  'no_answer',
  'confirmed',
  'wfd',
  'dip',
] as const;

/* ══════════════════════════════════════════════════════════════════════════
 * 2. THE SHEET
 * ══════════════════════════════════════════════════════════════════════════ */

export type SheetFieldKey =
  | 'product'
  | 'name'
  | 'mobile'
  | 'address'
  | 'quantity'
  | 'codAmount'
  | 'reference'
  | 'city'
  | 'area'
  | 'note'
  | 'lat'
  | 'lng'
  | 'nationalAddress';

export interface SheetField {
  key: SheetFieldKey;
  /** The header written into the downloadable template. */
  label: string;
  required: boolean;
  /** Drives the template's cell formatting and the mapper's sanity checks. */
  type: 'text' | 'number' | 'money';
  /**
   * Lower-cased fragments that identify this field in SOMEONE ELSE'S header.
   *
   * ▲ THIS IS THE WHOLE POINT OF THE MAPPING STEP. Nobody uses our template.
   * They export from Shopify, from a Google Sheet a colleague made in 2021,
   * from a delivery company's portal — and the client-name column is called
   * `client_name`, `Customer`, `اسم العميل` or `full name`. The auto-mapper
   * scores every one of THEIR headers against these fragments and pre-selects
   * the best; the operator can always override it, because a guess that cannot
   * be corrected is worse than no guess.
   *
   * Ordering matters: longer, more specific fragments are matched first by the
   * mapper, so "national address" cannot be stolen by "address".
   */
  aliases: readonly string[];
  /** Shown under the field in the mapping step and in the template's notes. */
  hint: string;
}

/**
 * ▲ ORDER IS THE TEMPLATE'S COLUMN ORDER. Required block first, exactly as the
 * spec states it, then the optional block. Reordering this reorders the
 * generated workbook.
 */
export const SHEET_FIELDS: readonly SheetField[] = [
  {
    key: 'product',
    label: 'Product',
    required: true,
    type: 'text',
    aliases: ['sku code', 'product code', 'item code', 'product', 'variant', 'article', 'sku', 'item', 'المنتج', 'الصنف'],
    hint: 'The SKU code. One row per product — repeat the row to add a second product to the same order.',
  },
  {
    key: 'name',
    label: 'Name',
    required: true,
    type: 'text',
    aliases: [
      'client name',
      'customer name',
      'full name',
      'recipient',
      'client',
      'customer',
      'buyer',
      'name',
      'اسم العميل',
      'الاسم',
    ],
    hint: 'Who the parcel is for.',
  },
  {
    key: 'mobile',
    label: 'Mobile',
    required: true,
    type: 'text',
    aliases: [
      'contact number',
      'phone number',
      'mobile number',
      'whatsapp',
      'telephone',
      'mobile',
      'phone',
      'msisdn',
      'tel',
      'الجوال',
      'الهاتف',
      'رقم',
    ],
    hint: 'Any format — +966…, 00966…, 0…, or bare. It is normalised on import.',
  },
  {
    key: 'address',
    label: 'Address',
    required: true,
    type: 'text',
    aliases: ['delivery address', 'street address', 'address', 'street', 'location', 'العنوان'],
    hint: 'Free text. Where the driver goes.',
  },
  {
    key: 'quantity',
    label: 'Quantity',
    required: true,
    type: 'number',
    aliases: ['quantity', 'units', 'pieces', 'qty', 'pcs', 'الكمية'],
    hint: 'Whole number, at least 1.',
  },
  {
    key: 'codAmount',
    label: 'COD Amount',
    required: true,
    type: 'money',
    aliases: [
      'cash on delivery',
      'cod amount',
      'order total',
      'grand total',
      'total',
      'amount',
      'price',
      'cod',
      'المبلغ',
      'الاجمالي',
      'الإجمالي',
    ],
    hint: 'What the customer pays at the door, for the WHOLE order. Same on every row of one order.',
  },

  /* ── optional ─────────────────────────────────────────────────────────── */
  {
    key: 'reference',
    label: 'Reference',
    required: false,
    type: 'text',
    aliases: [
      'order number',
      'external id',
      'reference',
      'order id',
      'order no',
      'invoice',
      'ref',
      'المرجع',
      'رقم الطلب',
    ],
    hint: 'YOUR order number. When present it is what groups rows into orders — two rows sharing a phone but not a reference become two orders.',
  },
  {
    key: 'city',
    label: 'City',
    required: false,
    type: 'text',
    aliases: ['city', 'town', 'المدينة'],
    hint: 'Matched by name against the chosen country. An unmatched name is kept as text, never a reason to skip.',
  },
  {
    key: 'area',
    label: 'Area',
    required: false,
    type: 'text',
    aliases: ['neighbourhood', 'neighborhood', 'district', 'area', 'zone', 'المنطقة', 'الحي'],
    hint: 'Matched within the matched city.',
  },
  {
    key: 'note',
    label: 'Note',
    required: false,
    type: 'text',
    aliases: ['remarks', 'comment', 'remark', 'notes', 'note', 'ملاحظات', 'ملاحظة'],
    hint: 'Anything the agent should read before calling.',
  },
  {
    key: 'lat',
    label: 'Lat',
    required: false,
    type: 'text',
    aliases: ['latitude', 'lat', 'خط العرض'],
    hint: 'Decimal degrees. Only stored together with Long.',
  },
  {
    key: 'lng',
    label: 'Long',
    required: false,
    type: 'text',
    aliases: ['longitude', 'long', 'lng', 'lon', 'خط الطول'],
    hint: 'Decimal degrees. Only stored together with Lat.',
  },
  {
    key: 'nationalAddress',
    label: 'National Address',
    required: false,
    type: 'text',
    aliases: ['national address', 'short address', 'wasel', 'واصل', 'العنوان الوطني'],
    hint: 'The Saudi short address (e.g. RQAA2929), where the customer gave one.',
  },
];

export const REQUIRED_FIELDS: readonly SheetFieldKey[] = SHEET_FIELDS.filter(
  (f) => f.required,
).map((f) => f.key);

/**
 * Alias fragments sorted LONGEST FIRST, paired with their field.
 *
 * Built once at module load rather than per call: the mapper runs it against
 * every header of every upload, and "national address" must beat "address" —
 * which it only does if the longer fragment is tested first.
 */
export const ALIAS_INDEX: ReadonlyArray<{
  fragment: string;
  key: SheetFieldKey;
}> = SHEET_FIELDS.flatMap((f) =>
  f.aliases.map((fragment) => ({ fragment, key: f.key })),
).sort((a, b) => b.fragment.length - a.fragment.length);

/* ══════════════════════════════════════════════════════════════════════════
 * 3. WHY A ROW DID NOT BECOME AN ORDER
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * ▲ SKIPPING IS PER ORDER, NOT PER ROW.
 *
 * An order is a GROUP of rows (one per product). If any row in the group is
 * unusable the WHOLE group is skipped — because half an order is worse than no
 * order: the customer is called about a parcel that is missing an item nobody
 * knows was dropped. The report still names the offending ROW so the operator
 * can fix that one cell and re-upload.
 */
export type SkipReason =
  | 'missing_field'
  | 'invalid_phone'
  | 'invalid_quantity'
  | 'invalid_cod'
  | 'unknown_sku'
  | 'merchant_mismatch'
  | 'sku_wrong_country'
  | 'sku_unpriced'
  | 'duplicate_open_order'
  | 'duplicate_in_file';

/**
 * Human sentences for the downloadable report. The `{}` is filled by the
 * validator with the specific column / code / order that caused it — a report
 * that says "missing field" without naming the field is a report the operator
 * has to guess against.
 */
export const SKIP_MESSAGE: Record<SkipReason, string> = {
  missing_field: 'Missing required field: {}',
  invalid_phone: 'Phone number could not be read: {}',
  invalid_quantity: 'Quantity must be a whole number of at least 1 (got {})',
  invalid_cod: 'COD amount is not a valid figure (got {})',
  unknown_sku: 'No such SKU: {}',
  merchant_mismatch: 'SKU {} belongs to a different merchant',
  sku_wrong_country: 'SKU {} is not sold in the selected country',
  sku_unpriced: 'SKU {} has no price set and cannot be sold',
  duplicate_open_order:
    'This customer already has an open order ({}) — nothing was imported',
  duplicate_in_file: 'The same customer appears earlier in this file (row {})',
};

/** Fill a `SKIP_MESSAGE` template's single `{}` placeholder. */
export function skipMessage(reason: SkipReason, detail: string): string {
  return SKIP_MESSAGE[reason].replace('{}', detail);
}

/**
 * Rows the client sends per request.
 *
 * Not a performance knob — the server handles 2,000 in one breath. It is a
 * PROGRESS knob and a body-size bound: four requests for a 2,000-row sheet is
 * four honest progress ticks instead of one spinner that either finishes or
 * doesn't, and a 50,000-row file never becomes a 10MB JSON body.
 */
export const IMPORT_CHUNK_ROWS = 500;

/** Hard ceiling on one upload. Above this, split the file. */
export const IMPORT_MAX_ROWS = 50_000;
