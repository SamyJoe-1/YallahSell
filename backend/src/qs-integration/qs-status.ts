import type { QsTargetStatus, StatusMapOverride } from './qs.types';

/**
 * QS status  →  OUR order status. A pure mapping table, nothing more.
 *
 * The module has NO statuses of its own. The only values that come out of here
 * are real order statuses from the order flow
 * (`wfd → dip → delivered | returned`):
 *
 *   QS code / word                         our order status
 *   ─────────────────────────────────────  ─────────────────────────────────
 *   new_order  ("Data Created")            dip        (parcel handed to QS)
 *   approve    ("Delivery On Progress")    dip        (still travelling)
 *   delivered / delivery / done / …        delivered
 *   returned / return / rto / …            returned
 *   cancel     ("Cancel")                  dip  + HOLD — see below
 *   anything we have not seen              dip  + unrecognised
 *
 * HOLD: our flow has no edge `dip → cancelled` (dip only leads to delivered or
 * returned), so a QS cancel cannot be mirrored. The order stays in `dip`, the
 * shipment is flagged, and a person decides. To make QS-cancel behave as a
 * return instead, add the word to the "= Returned" list in settings (overrides
 * win) — that is a business decision, not one this file takes silently.
 *
 * OBSERVED live on the demo account: new_order, approve, cancel. QS's real
 * delivered / returned words could not be observed there, so those sets are a
 * best-effort vocabulary, extendable from settings. An UNKNOWN word maps to
 * `dip` (do nothing): guessing "delivered" wrongly settles money and is only
 * undone by a Reset, guessing "still with QS" wrongly costs one more poll.
 */
const DELIVERED = new Set([
  'delivered',
  'delivery',
  'done',
  'completed',
  'closed',
]);
const RETURNED = new Set([
  'returned',
  'return',
  'rto',
  'return_to_origin',
  'returned_to_shipper',
  'return_completed',
]);
const HOLD = new Set(['cancel', 'cancelled', 'canceled']);
/** Codes seen live that mean "the order stays in DIP". */
const STAYS_IN_DIP = new Set(['new_order', 'approve']);

const norm = (v: string): string => v.trim().toLowerCase();

export interface MappedStatus {
  /** The order status the order should be in. */
  status: QsTargetStatus;
  /** QS cancelled it: leave the order where it is and flag it for a human. */
  hold: boolean;
  /** False when the word is in no list at all — worth logging. */
  recognised: boolean;
}

export function mapQsStatus(
  code: string,
  substatus: string,
  override?: StatusMapOverride | null,
): MappedStatus {
  const c = norm(code);
  const s = norm(substatus);
  const extra = (k: keyof StatusMapOverride): Set<string> =>
    new Set((override?.[k] ?? []).map(norm));
  const hit = (set: Set<string>): boolean => set.has(c) || set.has(s);

  // Overrides win: the owner corrects the vocabulary from real data.
  if (hit(extra('delivered'))) return known('delivered');
  if (hit(extra('returned'))) return known('returned');
  if (hit(extra('cancelled'))) return hold();

  if (HOLD.has(c)) return hold();
  if (RETURNED.has(c)) return known('returned');
  if (DELIVERED.has(c)) return known('delivered');
  // "Delivery On Progress" contains "deliver" and must NOT read as delivered, so
  // the substatus is matched as a whole word at the START, never as a substring.
  if (/^delivered\b/.test(s)) return known('delivered');
  if (/^(returned|return to)\b/.test(s)) return known('returned');
  if (STAYS_IN_DIP.has(c)) return known('dip');
  return { status: 'dip', hold: false, recognised: false };
}

const known = (status: QsTargetStatus): MappedStatus => ({
  status,
  hold: false,
  recognised: true,
});
const hold = (): MappedStatus => ({
  status: 'dip',
  hold: true,
  recognised: true,
});

/** True when QS's answer ends the parcel's journey (nothing left to poll). */
export function isFinal(m: MappedStatus): boolean {
  return m.hold || m.status !== 'dip';
}
