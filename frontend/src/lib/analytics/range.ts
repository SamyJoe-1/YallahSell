import type { Bucket, DatePresetKey, ResolvedRange } from "./types";

/**
 * Date-window maths for the report pages.
 *
 * Everything here is pure and works on ISO `YYYY-MM-DD` strings in LOCAL time.
 * Local, not UTC, on purpose: "today" on a report means the operator's today,
 * and a UTC day boundary puts the Gulf markets a day ahead of their own report
 * for three hours every night.
 */

export const MS_DAY = 86_400_000;

/** `Date` → `YYYY-MM-DD`, local calendar day. */
export function iso(d: Date): string {
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** `YYYY-MM-DD` → `Date` at local midnight (never the UTC-parsed variant). */
export function parseIso(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function addDays(s: string, n: number): string {
  const d = parseIso(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}

/** Inclusive day count between two ISO days. */
export function daysBetween(from: string, to: string): number {
  return Math.round((parseIso(to).getTime() - parseIso(from).getTime()) / MS_DAY) + 1;
}

export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  const last = parseIso(to).getTime();
  for (let d = parseIso(from); d.getTime() <= last; d.setDate(d.getDate() + 1)) {
    out.push(iso(d));
  }
  return out;
}

export const PRESET_LABELS: Record<DatePresetKey, string> = {
  today: "Today",
  yesterday: "Yesterday",
  last_7: "Last 7 days",
  last_30: "Last 30 days",
  last_90: "Last 90 days",
  this_month: "This month",
  last_month: "Last month",
  this_year: "This year",
  custom_date: "Custom Date",
  custom: "Custom range",
};

export const PRESET_ORDER: DatePresetKey[] = [
  "today",
  "yesterday",
  "last_7",
  "last_30",
  "last_90",
  "this_month",
  "last_month",
  "this_year",
  "custom_date",
  "custom",
];

/**
 * Turn a preset (or a custom pair) into concrete bounds.
 *
 * `today` is passed in rather than read from the clock so the caller can pin it
 * once per mount. Reading `new Date()` inside a render would let two components
 * on the same page straddle midnight and disagree about the window they are
 * describing — and it would make every render a fresh cache key.
 */
export function resolveRange(
  preset: DatePresetKey,
  today: string,
  customFrom?: string,
  customTo?: string,
): ResolvedRange {
  const t = parseIso(today);
  let from = today;
  let to = today;

  switch (preset) {
    case "today":
      break;
    case "yesterday":
      from = to = addDays(today, -1);
      break;
    case "last_7":
      from = addDays(today, -6);
      break;
    case "last_30":
      from = addDays(today, -29);
      break;
    case "last_90":
      from = addDays(today, -89);
      break;
    case "this_month":
      from = iso(new Date(t.getFullYear(), t.getMonth(), 1));
      break;
    case "last_month": {
      from = iso(new Date(t.getFullYear(), t.getMonth() - 1, 1));
      to = iso(new Date(t.getFullYear(), t.getMonth(), 0));
      break;
    }
    case "this_year":
      from = iso(new Date(t.getFullYear(), 0, 1));
      break;
    case "custom":
      from = customFrom || addDays(today, -29);
      to = customTo || today;
      break;
    // One field, one day — from and to are the same picked date.
    case "custom_date":
      from = to = customFrom || today;
      break;
  }

  // A range typed backwards is a slip, not an empty report — swap it rather
  // than rendering zeros the operator will read as "we sold nothing".
  if (parseIso(from) > parseIso(to)) [from, to] = [to, from];

  const days = eachDay(from, to);
  // The x-axis grain follows the window: 90 daily ticks on a quarter is an
  // unreadable comb, and 365 is a solid block of ink.
  const grain: ResolvedRange["grain"] =
    days.length <= 31 ? "day" : days.length <= 120 ? "week" : "month";

  return { from, to, days, grain, label: rangeLabel(from, to) };
}

/** The window immediately before this one, same length — the compare series. */
export function previousRange(r: ResolvedRange): ResolvedRange {
  const len = r.days.length;
  const to = addDays(r.from, -1);
  const from = addDays(to, -(len - 1));
  return { from, to, days: eachDay(from, to), grain: r.grain, label: rangeLabel(from, to) };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function shortDay(isoDay: string): string {
  const d = parseIso(isoDay);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function weekdayOf(isoDay: string): string {
  return WEEKDAYS[parseIso(isoDay).getDay()];
}

export function rangeLabel(from: string, to: string): string {
  if (from === to) return `${shortDay(from)} ${parseIso(from).getFullYear()}`;
  const a = parseIso(from);
  const b = parseIso(to);
  const sameYear = a.getFullYear() === b.getFullYear();
  const left = sameYear ? shortDay(from) : `${shortDay(from)} ${a.getFullYear()}`;
  return `${left} — ${shortDay(to)} ${b.getFullYear()}`;
}

/**
 * Chunk a window into the buckets a chart plots.
 *
 * Weekly buckets are anchored on the window's first day rather than on Monday:
 * an axis whose first bar covers two days because the range happened to start
 * on a Saturday reads as a collapse in demand that never happened.
 */
export function bucketize(r: ResolvedRange): Bucket[] {
  if (r.grain === "day") {
    return r.days.map((d) => ({ key: d, label: shortDay(d), days: [d] }));
  }
  if (r.grain === "week") {
    const out: Bucket[] = [];
    for (let i = 0; i < r.days.length; i += 7) {
      const slice = r.days.slice(i, i + 7);
      out.push({ key: slice[0], label: shortDay(slice[0]), days: slice });
    }
    return out;
  }
  const byMonth = new Map<string, string[]>();
  for (const d of r.days) {
    const key = d.slice(0, 7);
    const list = byMonth.get(key);
    if (list) list.push(d);
    else byMonth.set(key, [d]);
  }
  return [...byMonth.entries()].map(([key, days]) => ({
    key,
    label: `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(2, 4)}`,
    days,
  }));
}
