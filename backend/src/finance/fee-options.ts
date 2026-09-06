/**
 * The billable events a fee profile can charge for.
 *
 * ONE LIST, SERVER-SIDE, AND IT IS THE AUTHORITY — same arrangement as
 * `profile/social-platforms.ts`, for the same reason. `profile_fees.details` is
 * a JSON document precisely so this list can grow without a migration, but that
 * only holds if every write is checked against this file. An unvalidated key is
 * a typo that silently becomes a fee line nothing will ever bill, or a stored
 * string that reaches the invoice renderer as a label.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ADDING A NEW FEE
 * ─────────────────────────────────────────────────────────────────────────────
 * Append an entry below. That is the whole change:
 *
 *   • no migration          — `details` is JSON with a closed vocabulary
 *   • no frontend edit      — the form renders `profileFeeOptions` from here
 *   • no API version bump   — the payload shape does not change
 *
 * Existing profiles simply do not carry the new key, which reads as "not
 * charged" — the correct default for a fee nobody has agreed to yet.
 *
 * NEVER RENAME OR REUSE A `key`. It is what a stored document is keyed by and
 * what the order pipeline will match on. Renaming one orphans every profile
 * that priced it; reusing one silently reprices history. To retire a fee, mark
 * it `retired: true` — it stops being offered on new profiles while existing
 * documents keep resolving.
 */

/** Which group of checkboxes the option belongs to. */
export type FeeGroup = 'call_center' | 'logistic';

export interface FeeOption {
  /**
   * Stored as the key inside `details`. Lowercase, dotted, STABLE FOREVER.
   * Named after the event that triggers the charge, not after the label — the
   * label is a translation, the event is a fact.
   */
  key: string;
  group: FeeGroup;
  /** English fallback. The UI prefers `labelKey` from its own message catalog. */
  label: string;
  /** i18n message key the dashboard renders. */
  labelKey: string;
  /**
   * Offered on new profiles? A retired option still resolves for profiles that
   * already carry it — see the header on why keys are never deleted.
   */
  retired?: boolean;
}

export const FEE_OPTIONS: readonly FeeOption[] = [
  // ── Call center ────────────────────────────────────────────────────────────
  {
    key: 'order.handling',
    group: 'call_center',
    label: 'Per order handling',
    labelKey: 'fee.orderHandling',
  },
  {
    key: 'order.confirmed',
    group: 'call_center',
    label: 'Per confirmed order',
    labelKey: 'fee.orderConfirmed',
  },
  {
    key: 'order.upsell',
    group: 'call_center',
    label: 'Per up-sell',
    labelKey: 'fee.orderUpsell',
  },
  {
    key: 'order.crosssell',
    group: 'call_center',
    label: 'Per cross-sell',
    labelKey: 'fee.orderCrosssell',
  },
  {
    key: 'contact.call',
    group: 'call_center',
    label: 'Per call',
    labelKey: 'fee.contactCall',
  },
  {
    key: 'contact.email',
    group: 'call_center',
    label: 'Per email',
    labelKey: 'fee.contactEmail',
  },
  {
    key: 'contact.whatsapp',
    group: 'call_center',
    label: 'Per WhatsApp',
    labelKey: 'fee.contactWhatsapp',
  },

  // ── Logistics ──────────────────────────────────────────────────────────────
  {
    // Kept as `order.fulfilled` (stable forever — see the header). The WORK is
    // packing the parcel, done at `wfd`; the CHARGE fires on the terminal
    // outcome (delivered OR returned) so order types that skip `wfd` are still
    // billed. See order-mutations.service.ts.
    key: 'order.fulfilled',
    group: 'logistic',
    label: 'Fulfillment',
    labelKey: 'fee.orderFulfilled',
  },
  {
    key: 'order.delivered',
    group: 'logistic',
    label: 'Per delivered order',
    labelKey: 'fee.orderDelivered',
  },
  {
    key: 'order.returned',
    group: 'logistic',
    label: 'Per returned order',
    labelKey: 'fee.orderReturned',
  },
  {
    // Unpacking and grading a parcel that came back. Return leg only — accrued
    // on the move to `returned`.
    key: 'order.rto_unpacking',
    group: 'logistic',
    label: 'Unpacking RTO',
    labelKey: 'fee.rtoUnpacking',
  },
] as const;

const BY_KEY = new Map(FEE_OPTIONS.map((o) => [o.key, o]));

export function findFeeOption(key: string): FeeOption | undefined {
  return BY_KEY.get(key);
}

/**
 * Which fee groups an operation may price.
 *
 * The single source for both the form (which sections open) and the validator
 * (which sections a write may contain). Two copies of this mapping is how a
 * form that hides a section still saves it.
 */
export const GROUPS_FOR_OPERATION: Readonly<
  Record<
    'call_center' | 'logistic' | 'full_operation' | 'dropshipping',
    readonly FeeGroup[]
  >
> = {
  call_center: ['call_center'],
  logistic: ['logistic'],
  full_operation: ['call_center', 'logistic'],
  // 033. The drop-shipping bundle prices the SAME two groups as
  // `full_operation` — it is "the full package" by another name. Its only
  // distinct role is as a pickable price list on a drop-shipping Integration
  // (Stores → Integrations); it is never attached to an order.
  dropshipping: ['call_center', 'logistic'],
} as const;

/**
 * Amounts are decimal STRINGS, never JSON numbers — see 013_profile_fees.sql.
 *
 * Four decimal places because a per-call fee is routinely a fraction of a
 * currency unit, and ten integer digits because no per-order fee approaches
 * that and a longer string is a fuzzing attempt rather than a price. Leading
 * `+`/`-`, exponents and whitespace are all refused: this is a price, and every
 * one of those forms is a parser difference waiting to be exploited.
 */
const AMOUNT_RE = /^\d{1,10}(\.\d{1,4})?$/;

export function isValidFeeAmount(raw: unknown): raw is string {
  return typeof raw === 'string' && AMOUNT_RE.test(raw);
}
