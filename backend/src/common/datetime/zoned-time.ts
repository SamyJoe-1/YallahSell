/**
 * Wall-clock ⇄ instant conversion for an IANA timezone, with no dependency.
 *
 * The browser's date picker yields a NAIVE wall-clock string ("2026-09-25 15:00")
 * — no offset. `new Date()` on such a string reads it in the SERVER process's
 * zone, so the stored instant depended on where Node happened to run. These
 * helpers read it in the caller's zone instead.
 */

/** `YYYY-MM-DD[ T]HH:mm[:ss[.SSS]]` with NO `Z` / offset suffix. */
const NAIVE_DATETIME =
  /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    // Throws RangeError on an unknown zone — callers treat that as "no zone".
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** True when `tz` is a zone this runtime can resolve. Never throws. */
export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length === 0 || tz.length > 64) return false;
  try {
    formatterFor(tz);
    return true;
  } catch {
    return false;
  }
}

/** Offset of `timeZone` from UTC at the instant `utcMs`, in ms (Cairo summer = +3h). */
function offsetMs(utcMs: number, timeZone: string): number {
  const parts = formatterFor(timeZone).formatToParts(new Date(utcMs));
  const get = (t: string): number =>
    Number(parts.find((p) => p.type === t)?.value);
  const asIfUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  // Drop sub-second noise so the difference is a clean whole offset.
  return asIfUtc - Math.floor(utcMs / 1000) * 1000;
}

/**
 * If `value` is a naive datetime string, return the UTC instant at which that
 * wall clock read on the wall of `timeZone`; otherwise `null` (not naive — the
 * caller keeps its normal parse). Throws only on an unknown zone.
 *
 * DST: a wall time inside a spring-forward gap resolves to the instant just
 * after the jump; an ambiguous fall-back time resolves to the first occurrence.
 */
export function naiveWallClockToInstant(
  value: string,
  timeZone: string,
): Date | null {
  const m = NAIVE_DATETIME.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s, ms] = m;
  const guess = Date.UTC(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h),
    Number(mi),
    s ? Number(s) : 0,
    ms ? Number(ms.padEnd(3, '0')) : 0,
  );
  // Reject values Date.UTC silently rolls over (month 13, Feb 31, hour 25).
  const roll = new Date(guess);
  if (
    roll.getUTCFullYear() !== Number(y) ||
    roll.getUTCMonth() !== Number(mo) - 1 ||
    roll.getUTCDate() !== Number(d) ||
    roll.getUTCHours() !== Number(h) ||
    roll.getUTCMinutes() !== Number(mi)
  ) {
    return null;
  }
  // Two passes: the offset at the naive guess can differ from the offset at the
  // real instant when a DST boundary sits between them.
  const first = guess - offsetMs(guess, timeZone);
  const second = guess - offsetMs(first, timeZone);
  return new Date(second);
}
