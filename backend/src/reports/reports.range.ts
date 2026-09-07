/**
 * Date-window and bucketing helpers for the Reports aggregate.
 *
 * The frontend already resolves a preset to a `[from, to)` pair of local
 * calendar days (`lib/analytics/range.ts`); this module is the server-side
 * mirror that turns that window into the bucket grid the SQL groups on and the
 * charts plot against. It must agree with the frontend bucket count and labels
 * exactly, or the card mini-charts stop summing to their headline.
 *
 * Everything here is UTC. The catalog Prisma connection is pinned to `Etc/UTC`
 * (see CatalogPrismaService), so `DATE_FORMAT(created_at, …)` buckets in UTC;
 * we generate the bucket keys the same way so a day with no orders still gets a
 * zero row.
 */

export type ReportGrain = 'day' | 'week' | 'month' | 'year';

export interface ReportWindow {
  /** Inclusive lower bound. */
  from: Date;
  /** Exclusive upper bound. */
  to: Date;
}

export interface ReportBucketKey {
  /** The value `DATE_FORMAT` produces for a timestamp in this bucket. */
  key: string;
  /** Human label for the axis / tooltip. */
  label: string;
}

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/** Parse a bare `YYYY-MM-DD` (or full ISO) as a UTC instant. Invalid ⇒ throw. */
export function parseWindowBound(s: string, endOfDay = false): Date {
  const iso = s.length > 10 ? s : `${s}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`;
  const d = new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid date: ${s}`);
  }
  return d;
}

/** Whole days in `[from, to)`, rounded up. */
export function windowDays(w: ReportWindow): number {
  return Math.max(1, Math.round((w.to.getTime() - w.from.getTime()) / 86_400_000));
}

/**
 * Grain from the window length — the same thresholds the frontend uses:
 * ≤ 35 days → day, ≤ 26 weeks (182d) → week, ≤ 36 months (~1097d) → month,
 * beyond that → year.
 */
export function grainFor(w: ReportWindow): ReportGrain {
  const d = windowDays(w);
  if (d <= 35) return 'day';
  if (d <= 182) return 'week';
  if (d <= 1097) return 'month';
  return 'year';
}

/** The equal-length window immediately before `w` — for the card deltas. */
export function previousWindow(w: ReportWindow): ReportWindow {
  const span = w.to.getTime() - w.from.getTime();
  return { from: new Date(w.from.getTime() - span), to: new Date(w.from.getTime()) };
}

function utcParts(d: Date): { y: number; m: number; d: number } {
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** ISO week number (1-53) and ISO week-year for a UTC date. */
function isoWeek(d: Date): { year: number; week: number } {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = (t.getUTCDay() + 6) % 7; // Mon = 0
  t.setUTCDate(t.getUTCDate() - day + 3); // nearest Thursday
  const firstThursday = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  const week =
    1 +
    Math.round(
      ((t.getTime() - firstThursday.getTime()) / 86_400_000 -
        3 +
        ((firstThursday.getUTCDay() + 6) % 7)) /
        7,
    );
  return { year: t.getUTCFullYear(), week };
}

/**
 * The MySQL `DATE_FORMAT` mask for a grain, and the JS bucket-key builder that
 * must produce the identical string. Kept side by side so they cannot drift.
 */
export function grainSql(grain: ReportGrain): { format: string } {
  switch (grain) {
    case 'day':
      return { format: '%Y-%m-%d' };
    case 'week':
      return { format: '%x-W%v' }; // ISO year - ISO week, Monday-first
    case 'month':
      return { format: '%Y-%m' };
    case 'year':
      return { format: '%Y' };
  }
}

function keyOf(d: Date, grain: ReportGrain): ReportBucketKey {
  const { y, m, d: day } = utcParts(d);
  switch (grain) {
    case 'day':
      return { key: `${y}-${pad(m + 1)}-${pad(day)}`, label: `${MONTHS[m]} ${day}` };
    case 'week': {
      const { year, week } = isoWeek(d);
      return { key: `${year}-W${pad(week)}`, label: `W${week}` };
    }
    case 'month':
      return { key: `${y}-${pad(m + 1)}`, label: `${MONTHS[m]} ${String(y).slice(2)}` };
    case 'year':
      return { key: `${y}`, label: `${y}` };
  }
}

function stepStart(d: Date, grain: ReportGrain): Date {
  const { y, m, d: day } = utcParts(d);
  switch (grain) {
    case 'day':
      return new Date(Date.UTC(y, m, day));
    case 'week': {
      const dow = (new Date(Date.UTC(y, m, day)).getUTCDay() + 6) % 7;
      return new Date(Date.UTC(y, m, day - dow));
    }
    case 'month':
      return new Date(Date.UTC(y, m, 1));
    case 'year':
      return new Date(Date.UTC(y, 0, 1));
  }
}

function advance(d: Date, grain: ReportGrain): Date {
  const { y, m, d: day } = utcParts(d);
  switch (grain) {
    case 'day':
      return new Date(Date.UTC(y, m, day + 1));
    case 'week':
      return new Date(Date.UTC(y, m, day + 7));
    case 'month':
      return new Date(Date.UTC(y, m + 1, 1));
    case 'year':
      return new Date(Date.UTC(y + 1, 0, 1));
  }
}

/**
 * Every bucket key/label in `[from, to)` for the grain, in order — the grid the
 * service left-joins the SQL result onto so gaps render as zero.
 */
export function bucketGrid(w: ReportWindow, grain: ReportGrain): ReportBucketKey[] {
  const out: ReportBucketKey[] = [];
  let cursor = stepStart(w.from, grain);
  const seen = new Set<string>();
  // Hard ceiling so a pathological window can never spin here.
  for (let i = 0; i < 4000 && cursor < w.to; i++) {
    const k = keyOf(cursor, grain);
    if (!seen.has(k.key)) {
      seen.add(k.key);
      out.push(k);
    }
    cursor = advance(cursor, grain);
  }
  return out;
}
