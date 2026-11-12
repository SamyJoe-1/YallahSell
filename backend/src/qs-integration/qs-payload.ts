import type { QsCreatePayload } from './qs.types';

/**
 * Our order → the QS `orders/create` body. PURE: no I/O, so every rule below is
 * unit-tested (qs-payload.spec.ts) and the same builder serves the real push and
 * the "dry run" the settings page offers.
 *
 * Rules, each from a thing QS actually does:
 *   • `reference` is deterministic from (order id, epoch). A retry after a
 *     timeout MUST send the same reference — QS answers a repeat with code 22
 *     plus the original AWB, which is how a lost response is recovered without
 *     ever making a second parcel. Epoch > 1 (an order re-opened by Reset)
 *     gets a new reference so it can ship again.
 *   • QS wants a LOCAL mobile ("0590232123"), not E.164.
 *   • Every order in this platform is cash-on-delivery, so `payment_type` is COD
 *     and `cod_amount` is what the customer pays at the door (final_total, else
 *     grand_total). A zero amount is refused rather than sent: a courier told to
 *     collect nothing on a COD parcel is a silent loss.
 *   • Our SKUs carry no weight; 1 kg is the documented sample value.
 */
export interface QsOrderInput {
  id: bigint;
  /** 119 — the order's fee-profile ID prefix (sent in front of the id). */
  idPrefix?: string | null;
  /** 120 — the order's fee-profile ID suffix (sent after the id). */
  idSuffix?: string | null;
  epoch: number;
  clientName: string;
  clientPhone: string;
  clientPhoneE164: string;
  clientEmail: string | null;
  city: string | null;
  area: string | null;
  address: string | null;
  nationalAddress: string | null;
  lat: number | null;
  lng: number | null;
  codAmount: number;
  items: Array<{
    sku: string;
    qty: number;
    price: number;
    imageUrl: string | null;
  }>;
}

/**
 * What QS sees as Customer Reference: the order id, never epoch-suffixed. 119/120: with
 * the order's fee-profile ID prefix IN FRONT and/or suffix AFTER when they have one
 * ("C8000003-SA"); with neither it is the bare id exactly as before.
 */
export const qsWireReference = (
  orderId: bigint,
  idPrefix?: string | null,
  idSuffix?: string | null,
): string => `${idPrefix ?? ''}${orderId}${idSuffix ?? ''}`;

/** Our internal per-epoch key (unique in qs_shipments). NEVER sent to QS. */
export const qsReference = (orderId: bigint, epoch: number): string =>
  epoch > 1 ? `${orderId}-${epoch}` : String(orderId);

export function toLocalMobile(e164: string, raw: string): string {
  const digits = (s: string): string => s.replace(/\D/g, '');
  const e = digits(e164);
  if (e.startsWith('966') && e.length === 12) return `0${e.slice(3)}`;
  const r = digits(raw);
  if (r.startsWith('966') && r.length === 12) return `0${r.slice(3)}`;
  if (r.startsWith('5') && r.length === 9) return `0${r}`;
  return r;
}

export type BuildResult =
  { ok: true; payload: QsCreatePayload } | { ok: false; problems: string[] };

export function buildQsPayload(o: QsOrderInput): BuildResult {
  const problems: string[] = [];
  if (!o.clientName.trim()) problems.push('customer name is empty');
  const mobile = toLocalMobile(o.clientPhoneE164, o.clientPhone);
  // Saudi mobiles are 9 digits (10 with the leading 0); Kuwait / Bahrain / Oman /
  // Qatar national numbers are 8, so the floor is per country, not Saudi's.
  const isSaudi = o.clientPhoneE164.replace(/\D/g, '').startsWith('966');
  if (mobile.length < (isSaudi ? 9 : 8))
    problems.push('customer mobile is missing or too short');
  if (!o.city?.trim()) problems.push('customer city is empty');
  if (!o.address?.trim()) problems.push('customer address is empty');
  if (!(o.codAmount > 0)) problems.push('COD amount is zero');
  if (o.items.length === 0) problems.push('order has no items');
  for (const i of o.items) {
    if (!i.sku.trim()) problems.push('an item has no SKU code');
    if (!(i.qty > 0)) problems.push(`item ${i.sku}: quantity must be > 0`);
  }
  if (problems.length) return { ok: false, problems };

  return {
    ok: true,
    payload: {
      reference: qsWireReference(o.id, o.idPrefix, o.idSuffix),
      name: o.clientName.trim(),
      mobile,
      email: o.clientEmail?.trim() || '',
      city: o.city!.trim(),
      area: o.area?.trim() || o.city!.trim(),
      latitude: coord(o.lat),
      longitude: coord(o.lng),
      short_address: o.nationalAddress?.trim() || '',
      address: o.address!.trim(),
      payment_type: 'COD',
      cod_amount: round2(o.codAmount),
      items: o.items.map((i) => ({
        sku: i.sku.trim(),
        pieces: i.qty,
        weight: 1,
        price: round2(i.price),
        product_image_url: i.imageUrl ?? '',
      })),
    },
  };
}

/**
 * QS validates coordinates as text. Verified live: numeric 0, null and "" are
 * all refused ("Verify Customer Longitude or add value 0.0"); the string "0.0"
 * and real numbers are accepted. Most orders have no coordinates, so this is the
 * common path, not an edge.
 */
export const coord = (n: number | null): string =>
  n === null || !Number.isFinite(n) || n === 0 ? '0.0' : String(n);

const round2 = (n: number): number => Math.round(n * 100) / 100;
