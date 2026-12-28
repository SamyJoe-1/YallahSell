/**
 * THE TEMPLATE every source is reshaped into (047).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ONE SHAPE, ONE WRITE PATH
 * ═════════════════════════════════════════════════════════════════════════════
 * Shopify, EasyOrder, a custom platform and a Google Sheet each describe an
 * order differently. A per-source ADAPTER (one pure function each, in this
 * folder) is the ONLY place that knows a source's vocabulary; every adapter
 * emits this exact object, and `OrderIngestService` consumes only this. Adding
 * a fifth source is a new adapter and a new `switch` arm — nothing downstream
 * moves.
 *
 * An adapter does two things and no more: it VALIDATES nothing (the ingest
 * service owns every business rule) and it INVENTS nothing — it copies the
 * source's values into these slots, coercing types defensively because the
 * payload is attacker-controlled. Geo names stay as free text and SKU codes
 * stay unresolved; turning "Cairo" into a city id and "SA-SC-177" into a
 * catalogue row needs the order's country and merchant scope, which only the
 * ingest service has.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT IS **NOT** HERE: the commercial scope
 * ─────────────────────────────────────────────────────────────────────────────
 * `type`, `merchantId`, `countryId`, `feeProfileId` are never in a payload —
 * they come from the `Integration` row's configuration. The canonical order is
 * the CUSTOMER + CART half; the ingest service injects the scope half.
 */
import { toAsciiDigits } from '../../orders/phone';

/** Which door the order came through. */
export type IntakeSource =
  | 'shopify'
  | 'easy_order'
  | 'custom'
  | 'google_sheet'
  | 'excel'
  | 'salla'
  | 'lightfunnels'
  /** Canonical-field bulk insert via the Partner REST API — no mapping layer. */
  | 'partner_rest';

/** One cart line, still in the source's own words. */
export interface CanonicalLine {
  /** SKU CODE as the source sent it. Resolved against the integration's product
   *  scope by the ingest service; never trusted to exist here. */
  sku: string | null;
  /** >= 1. Coerced; a missing or junk quantity falls back to 1. */
  quantity: number;
  /** Decimal STRING, or null to mean "use the SKU's trader price". Never a
   *  float — a price that has been through `JSON.parse` is not the number that
   *  was sent. */
  unitPrice: string | null;
}

/**
 * Where the order came from, in the merchant's terms — folded into
 * `orders.extra_json` under fixed keys by the ingest service.
 *
 *   storeUrl    → extra_json.store_url    the storefront / sheet identity
 *   utmSource   → extra_json.utm_source   campaign attribution, when volunteered
 *   externalRef → extra_json.external_ref THEIR order number
 *
 * ▲ `externalRef` is ALSO the intake dedupe input and shows in operator logs,
 *   but it is NEVER a column on `orders` — migration 034 removed that on
 *   purpose. It rides only in the JSON bag.
 */
export interface CanonicalProvenance {
  source: IntakeSource;
  storeUrl: string | null;
  utmSource: string | null;
  externalRef: string | null;
}

/** The full template. */
export interface CanonicalOrder {
  clientName: string | null;
  /** Raw, as typed/sent. Normalised SERVER-SIDE — `clients.phone_e164` is
   *  UNIQUE and that only holds while ONE code path produces the value. */
  phone: string | null;
  /** A dial-code hint if the source gives one (Shopify country code); the
   *  integration's country dial code is the fallback. */
  phoneCodeHint: string | null;
  /** Free text, matched against the integration country's cities in memory. */
  city: string | null;
  area: string | null;
  address: string | null;
  nationalAddress: string | null;
  /** The customer / merchant note → `orders.client_note`. Only mapped sources fill it. */
  note: string | null;
  /** Decimal degrees as strings; stored only as a pair. */
  lat: string | null;
  lng: string | null;
  /** The whole order's price — what the courier collects. Decimal string. */
  codAmount: string | null;
  lines: CanonicalLine[];
  provenance: CanonicalProvenance;
  /** Mapped non-canonical fields the merchant asked to carry through, plus any
   *  source metadata worth keeping (Shopify `financial_status`). string→string,
   *  merged into `orders.extra_json`. */
  extras: Record<string, string>;
}

/* ══════════════════════════════════════════════════════════════════════════
 * DEFENSIVE COERCION
 * ══════════════════════════════════════════════════════════════════════════
 * Every helper takes `unknown` and returns something safe. A field that is a
 * number in the docs arrives as an object, an array, or a 10 MB string when
 * someone is probing, and the adapter must not throw two layers down inside a
 * `.trim()`. Lifted verbatim from the old `IntegrationIngestService` so the
 * parsing rules do not drift when that file is retired.
 */

export function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') return v.trim().slice(0, 500) || null;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return null;
}

/** Kept as a STRING all the way to the database: these are money. */
export function num(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  const n =
    typeof v === 'number' ? v : Number(String(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n.toFixed(2) : null;
}

export function int(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n < 100_000 ? n : fallback;
}

/** Digits and a leading `+`, nothing else. */
export function cleanPhone(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  // Arabic digits first, or the filter below deletes them and the phone is lost.
  const cleaned = toAsciiDigits(s).replace(/[^0-9+]/g, '');
  return cleaned.length >= 6 ? cleaned.slice(0, 32) : null;
}

/** Pull `utm_source` out of a landing-site URL or query string, if present. */
export function utmSourceFrom(landingSite: unknown): string | null {
  const s = str(landingSite);
  if (!s) return null;
  const q = s.includes('?') ? s.slice(s.indexOf('?') + 1) : s;
  try {
    const val = new URLSearchParams(q).get('utm_source');
    return val ? val.trim().slice(0, 190) : null;
  } catch {
    return null;
  }
}
