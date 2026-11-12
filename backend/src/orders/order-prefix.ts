/**
 * 119 — the optional ID prefix of a fee profile ("C", "CS-", "1C"), shown in front
 * of an order's numeric id on three surfaces only: the queue table, the quick-view
 * pop-up and the orders export; and sent to QS as the customer reference.
 *
 * 120 — the optional ID suffix of a fee profile ("-SA", "X"), appended AFTER the
 * numeric id. Together they produce {prefix}{id}{suffix}, e.g. "C8000003-SA".
 *
 * The numeric `orders.id` is NEVER changed. Both values are derived from the
 * order's fee profile (`feeProfileId`, else the private drop profile `dropProfileId`).
 *
 * Rules (one definition, shared by the profile form's server-side validation, the
 * search parser and the QS webhook):
 *   - 1..5 characters of [A-Za-z0-9-]
 *   - at least one letter (digits-only, or digits + hyphen only, is refused)
 *   - never ends with a digit — so in "C8000003" the split between prefix and id
 *     is unambiguous: the trailing digit run IS the id
 *   - must not read as a number once an id is appended (Number("0X"+"1") is a
 *     hex literal, "1E"+"5" is 100000): the export sheet coerces numeric-looking
 *     cells, and that would silently turn the reference into a different number.
 *
 * The same shape rules apply to the suffix. Because the suffix comes AFTER the
 * numeric id the "ends with a digit" and "reads as a number" checks are applied
 * to the suffix itself (not to suffix+id), keeping them human-safe.
 */

export const PREFIX_MAX_LEN = 5;
export const SUFFIX_MAX_LEN = 5;

const PREFIX_SHAPE = /^[A-Za-z0-9-]{1,5}$/;
const SUFFIX_SHAPE = /^[A-Za-z0-9-]{1,5}$/;

/** Why a prefix is invalid, or null when it is fine. Message is user-facing. */
export function prefixProblem(prefix: string): string | null {
  if (!PREFIX_SHAPE.test(prefix)) {
    return `The ID prefix is 1 to ${PREFIX_MAX_LEN} characters: letters, digits or "-".`;
  }
  if (!/[A-Za-z]/.test(prefix)) {
    return 'The ID prefix must contain at least one letter.';
  }
  if (/\d$/.test(prefix)) {
    return 'The ID prefix cannot end with a digit.';
  }
  if (Number.isFinite(Number(`${prefix}1`))) {
    return 'That ID prefix would read as a number in the exported sheet. Pick another.';
  }
  return null;
}

/** Why a suffix is invalid, or null when it is fine. Message is user-facing. */
export function suffixProblem(suffix: string): string | null {
  if (!SUFFIX_SHAPE.test(suffix)) {
    return `The ID suffix is 1 to ${SUFFIX_MAX_LEN} characters: letters, digits or "-".`;
  }
  if (!/[A-Za-z]/.test(suffix)) {
    return 'The ID suffix must contain at least one letter.';
  }
  if (/\d$/.test(suffix)) {
    return 'The ID suffix cannot end with a digit.';
  }
  if (Number.isFinite(Number(`${suffix}1`))) {
    return 'That ID suffix would read as a number in the exported sheet. Pick another.';
  }
  return null;
}

/** Trim; blank → null (the default: no prefix). Throws nothing — see prefixProblem. */
export function normalizePrefix(raw: string | null | undefined): string | null {
  const v = (raw ?? '').trim();
  return v === '' ? null : v;
}

/** Trim; blank → null (the default: no suffix). Throws nothing — see suffixProblem. */
export function normalizeSuffix(raw: string | null | undefined): string | null {
  const v = (raw ?? '').trim();
  return v === '' ? null : v;
}

/** What the screens, the export and QS show for an order. */
export function displayOrderId(
  id: bigint | string | number,
  prefix: string | null | undefined,
  suffix?: string | null | undefined,
): string {
  return `${prefix ?? ''}${id}${suffix ?? ''}`;
}

/**
 * Splits a pasted token that LOOKS like prefix + id ("C8000003", "CS-8000003")
 * into its parts. Returns null for everything else — plain ids, phones, AWBs,
 * SKU codes ("SA-17-MR-1032"), references: those keep their existing meaning and
 * this is only ever ONE MORE arm OR-ed beside them.
 *
 * The prefix half is validated with the SAME rules as the profile form, so a
 * token that could not be a real prefix is never treated as one.
 */
export function splitPrefixedId(
  token: string,
): { prefix: string; id: bigint } | null {
  const m = /^([A-Za-z0-9-]{0,4}[A-Za-z-])(\d{1,15})$/.exec(token);
  if (!m) return null;
  if (prefixProblem(m[1]) !== null) return null;
  return { prefix: m[1], id: BigInt(m[2]) };
}

/**
 * Splits a pasted token that LOOKS like id + suffix ("8000003-SA", "8000003X")
 * into its parts. Returns null for everything else.
 *
 * The suffix half is validated with the SAME rules as the profile form, so a
 * token that could not be a real suffix is never treated as one.
 */
export function splitSuffixedId(
  token: string,
): { id: bigint; suffix: string } | null {
  const m = /^(\d{1,15})([A-Za-z0-9-]{1,5})$/.exec(token);
  if (!m) return null;
  if (suffixProblem(m[2]) !== null) return null;
  return { id: BigInt(m[1]), suffix: m[2] };
}

/** Splits a decorated ID, including tokens that carry both a prefix and suffix. */
export function splitDecoratedId(
  token: string,
): { prefix: string | null; id: bigint; suffix: string | null } | null {
  const m = /^([A-Za-z0-9-]{0,5}?)(\d{1,15})([A-Za-z0-9-]{0,5})$/.exec(token);
  if (!m || (!m[1] && !m[3])) return null;
  if (m[1] && prefixProblem(m[1]) !== null) return null;
  if (m[3] && suffixProblem(m[3]) !== null) return null;
  return { prefix: m[1] || null, id: BigInt(m[2]), suffix: m[3] || null };
}
