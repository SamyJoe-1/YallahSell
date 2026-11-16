/**
 * The canonical order vocabulary — OUR field names, which every integration
 * type maps onto from its own.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY A CLOSED LIST IN CODE
 * ─────────────────────────────────────────────────────────────────────────────
 * `integration_custom.document` and `integration_google_sheet.column_mapping`
 * are JSON columns, so nothing in the database constrains which keys appear in
 * them. Without this file they become the usual write-anything swamp: a typo
 * (`Phon`) is stored happily, the webhook then reads `null` for every order, and
 * the failure shows up weeks later as "some leads have no phone number".
 *
 * So the vocabulary lives here, the write path validates against it, and the
 * form renders from it. One list, three consumers — the same arrangement
 * `fee-options.ts` uses for `profile_fees.details`, and for the same reason.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE KEYS ARE FROZEN STRINGS, NOT AN ENUM TO BE TIDIED
 * ─────────────────────────────────────────────────────────────────────────────
 * `'COD Amount'` has a space and a capital. `'SKU'` is shouted. They look like
 * labels and they are not — they are the literal keys inside documents already
 * written by the old Laravel app, which this platform must keep reading.
 * Renaming one to `cod_amount` silently breaks every integration configured
 * before the rename, because the stored document still says `COD Amount` and
 * the lookup would miss.
 *
 * Display text is `labelKey`, an i18n key owned by the dashboard. Rename freely
 * there; never here.
 */

/** Whether the webhook can build a usable lead without this field. */
export type KeyRequirement = 'required' | 'optional';

export interface OrderKey {
  /** The literal key stored in the mapping document. FROZEN — see above. */
  key: string;
  labelKey: string;
  requirement: KeyRequirement;
  /** Operator-facing hint rendered under the input in the mapping editor. */
  hint?: string;
}

/**
 * TOP-LEVEL FIELDS — one value per order.
 *
 * Carried over verbatim from the old `Integrations\Create::initCustomPlatformRows`
 * and the `$knownKeys` list in `WebhookController::custom`, which had drifted
 * apart from each other: the form offered `Store` and `Weight`, the controller's
 * known-key list included them, but `Date` appeared only in the Google Sheet
 * variant. Unified here so both integration types speak one vocabulary.
 */
export const ORDER_KEYS: readonly OrderKey[] = [
  {
    key: 'Reference',
    labelKey: 'intKey.reference',
    requirement: 'optional',
    // Their order number, kept so a merchant can match our lead back to the
    // order in his own admin. Optional because not every platform sends one,
    // and refusing the order over a missing reference would lose a real sale.
    hint: 'Their order id, echoed back on every report.',
  },
  { key: 'Name', labelKey: 'intKey.name', requirement: 'required' },
  {
    key: 'Phone',
    labelKey: 'intKey.phone',
    requirement: 'required',
    // THE one field a COD lead cannot survive without: the entire fulfilment
    // model is "someone calls this number". The old Shopify handler already
    // skipped payload with no phone (returning 200, not an error — see the
    // controller) and this marks that rule at the vocabulary level.
    hint: 'A COD lead with no phone number cannot be called, and is rejected.',
  },
  { key: 'City', labelKey: 'intKey.city', requirement: 'required' },
  { key: 'Address', labelKey: 'intKey.address', requirement: 'required' },
  {
    key: 'COD Amount',
    labelKey: 'intKey.codAmount',
    requirement: 'required',
    hint: 'What the courier collects at the door, in the country currency.',
  },
  {
    key: 'National Address',
    labelKey: 'intKey.nationalAddress',
    requirement: 'optional',
  },
  { key: 'Note', labelKey: 'intKey.note', requirement: 'optional' },
  { key: 'Store', labelKey: 'intKey.store', requirement: 'optional' },
  {
    key: 'Product Description',
    labelKey: 'intKey.productDescription',
    requirement: 'optional',
  },
  { key: 'Area', labelKey: 'intKey.area', requirement: 'optional' },
  {
    key: 'Payment Type',
    labelKey: 'intKey.paymentType',
    requirement: 'optional',
  },
  { key: 'Weight', labelKey: 'intKey.weight', requirement: 'optional' },
  {
    key: 'Date',
    labelKey: 'intKey.date',
    requirement: 'optional',
    // Sheet-only in the old app. Offered to both types now: a webhook that
    // replays yesterday's orders should be able to say so, and the alternative
    // is silently stamping them with the time we happened to receive them.
    hint: 'When the order was placed on their side, if they send it.',
  },
] as const;

/**
 * LINE-ITEM FIELDS — repeated once per product in the order.
 *
 * Nested under a `Products` key in the stored document rather than flattened to
 * `Products.SKU`, because the payload carries an ARRAY here and a flat notation
 * collides the moment a merchant names a top-level field `Products.SKU`.
 */
export const PRODUCT_KEYS: readonly OrderKey[] = [
  {
    key: 'SKU',
    labelKey: 'intKey.sku',
    requirement: 'required',
    // THE JOIN. This is what gets matched against the connection's product
    // scope; without it a line item cannot be resolved to anything we stock,
    // and the old controller `continue`d past such rows.
    hint: 'Must match a SKU code from the products attached below.',
  },
  { key: 'Pieces', labelKey: 'intKey.pieces', requirement: 'required' },
  {
    key: 'Price',
    labelKey: 'intKey.price',
    requirement: 'optional',
    // Falls back to the SKU's trader price, exactly as the old controller did
    // (`$price = $skuData['trader_price'] ?? 0`). Optional because plenty of
    // platforms send only quantity and let the seller's own price list rule.
    hint: 'Left blank, we use the SKU trader price.',
  },
] as const;

/** The nested key under which line-item mappings live inside the document. */
export const PRODUCTS_GROUP = 'Products';

const TOP_LEVEL = new Set(ORDER_KEYS.map((k) => k.key));
const LINE_ITEM = new Set(PRODUCT_KEYS.map((k) => k.key));

export function isOrderKey(key: string): boolean {
  return TOP_LEVEL.has(key);
}
export function isProductKey(key: string): boolean {
  return LINE_ITEM.has(key);
}

export const REQUIRED_ORDER_KEYS = ORDER_KEYS.filter(
  (k) => k.requirement === 'required',
).map((k) => k.key);
export const REQUIRED_PRODUCT_KEYS = PRODUCT_KEYS.filter(
  (k) => k.requirement === 'required',
).map((k) => k.key);

/**
 * The stored mapping document: OUR key → THEIR parameter name.
 *
 *   { "Name": "customer_name",
 *     "Phone": "mobile",
 *     "Products": { "SKU": "item_code", "Pieces": "qty" } }
 *
 * Ours→theirs, not theirs→ours, and the direction is worth stating because both
 * are defensible and mixing them is silent corruption. Stored this way because
 * it is the direction a HUMAN edits in: the form lists our fixed keys down the
 * left and the merchant fills his names in on the right. The webhook inverts it
 * once, at request time, to walk his body — see `invertMapping`.
 */
export type MappingDocument = Record<string, string | Record<string, string>>;

export interface MappingInput {
  /** Our key → their parameter. Blank values mean "not mapped". */
  fields: Record<string, string>;
  /** Line-item sub-mapping. */
  products: Record<string, string>;
  /**
   * Extra fields the merchant wants carried through verbatim. THEIR name is
   * both key and value — we have no canonical slot for these, so they land in
   * the lead's `other` bag under the merchant's own naming, exactly as the old
   * controller's trailing `foreach ($extractedData ...)` did.
   */
  extras?: Record<string, string>;
}

export class MappingError extends Error {}

/**
 * Validate a mapping and build the document to store.
 *
 * THIS IS THE VALIDATION BOUNDARY for both JSON columns. Five refusals, each a
 * real failure mode rather than a formality:
 *
 *   • unknown key        → a typo that would silently never be read
 *   • missing required   → a connection that cannot produce a callable lead,
 *                          which otherwise only surfaces as empty leads later
 *   • blank parameter    → same thing, spelled differently
 *   • duplicate target   → two of our fields reading one of their columns; the
 *                          merchant almost certainly meant something else
 *   • reserved extra     → an "extra" whose name collides with a canonical key,
 *                          which would overwrite the real value on ingest
 */
export function buildMappingDocument(input: MappingInput): MappingDocument {
  const doc: MappingDocument = {};
  const claimed = new Map<string, string>();

  const take = (ourKey: string, theirParam: string, scope: string): string => {
    const param = theirParam.trim();
    if (!param) {
      throw new MappingError(`"${ourKey}" needs the matching field name.`);
    }
    // Case-insensitive: JSON keys are case-sensitive but humans reading a
    // payload are not, and `Total` vs `total` mapped to two of our fields is a
    // mistake far more often than it is a intent.
    const seenAs = claimed.get(`${scope}:${param.toLowerCase()}`);
    if (seenAs) {
      throw new MappingError(
        `"${param}" is mapped to both "${seenAs}" and "${ourKey}" — one field cannot fill two. Clear it from one of them.`,
      );
    }
    claimed.set(`${scope}:${param.toLowerCase()}`, ourKey);
    return param;
  };

  for (const [ourKey, theirParam] of Object.entries(input.fields)) {
    if (!isOrderKey(ourKey)) {
      throw new MappingError(`Unknown field "${ourKey}".`);
    }
    if (!theirParam?.trim()) continue; // optional and left blank
    doc[ourKey] = take(ourKey, theirParam, 'top');
  }

  for (const key of REQUIRED_ORDER_KEYS) {
    if (!doc[key]) throw new MappingError(`"${key}" must be mapped.`);
  }

  const products: Record<string, string> = {};
  for (const [ourKey, theirParam] of Object.entries(input.products)) {
    if (!isProductKey(ourKey)) {
      throw new MappingError(`Unknown product field "${ourKey}".`);
    }
    if (!theirParam?.trim()) continue;
    products[ourKey] = take(ourKey, theirParam, 'item');
  }
  for (const key of REQUIRED_PRODUCT_KEYS) {
    if (!products[key]) {
      throw new MappingError(`Product field "${key}" must be mapped.`);
    }
  }
  doc[PRODUCTS_GROUP] = products;

  for (const [name, theirParam] of Object.entries(input.extras ?? {})) {
    const clean = name.trim();
    if (!clean) continue;
    if (isOrderKey(clean) || clean === PRODUCTS_GROUP) {
      throw new MappingError(
        `"${clean}" is a standard field — map it above instead of adding it as an extra.`,
      );
    }
    doc[clean] = take(clean, theirParam || clean, 'top');
  }

  return doc;
}

/**
 * THEIR parameter → OUR key, for the ingest path.
 *
 * Built once per request from the stored document, then used to walk the body.
 * The nested `Products` map is returned separately because it is applied per
 * line item, not to the envelope — flattening the two would let a top-level
 * field named `qty` capture a line item's quantity.
 *
 * This is the same inversion the old `WebhookController::custom` did inline with
 * `$reverseMap` / `$productsParamMap`; it is a function here because three call
 * sites need it and one of them is a unit test.
 */
export function invertMapping(doc: MappingDocument): {
  fields: Map<string, string>;
  products: Map<string, string>;
} {
  const fields = new Map<string, string>();
  const products = new Map<string, string>();
  for (const [ourKey, value] of Object.entries(doc ?? {})) {
    if (ourKey === PRODUCTS_GROUP && value && typeof value === 'object') {
      for (const [pKey, pParam] of Object.entries(value)) {
        if (typeof pParam === 'string') products.set(pParam, pKey);
      }
    } else if (typeof value === 'string') {
      fields.set(value, ourKey);
    }
  }
  return { fields, products };
}

/**
 * Read a stored document back into the shape the form edits.
 *
 * TOLERANT ON READ, STRICT ON WRITE — the same contract `FinanceService.
 * readLines` states. A key that is no longer in the vocabulary (retired, or
 * written by an older deploy) is dropped rather than thrown on: one stale key
 * must not take out the whole Integrations page, and it disappears the next
 * time the merchant saves. Anything unrecognised that is not our key is
 * returned as an EXTRA, which is what it effectively is.
 */
export function readMappingDocument(raw: unknown): MappingInput {
  const out: MappingInput = { fields: {}, products: {}, extras: {} };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;

  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (key === PRODUCTS_GROUP) {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        for (const [pKey, pParam] of Object.entries(
          value as Record<string, unknown>,
        )) {
          if (isProductKey(pKey) && typeof pParam === 'string') {
            out.products[pKey] = pParam;
          }
        }
      }
      continue;
    }
    if (typeof value !== 'string') continue;
    if (isOrderKey(key)) out.fields[key] = value;
    else out.extras![key] = value;
  }
  return out;
}
