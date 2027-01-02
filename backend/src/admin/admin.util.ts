import { AdminListArgs, DatePreset, MAX_PAGE } from './admin.args';
import type { PageInfoModel } from './admin.models';

/**
 * The two pieces of logic every admin list shares. They live here rather than
 * in a base class because a service that needs them can call a function; a
 * service that inherits them acquires a parent it must then fight.
 */

export interface DateWindow {
  gte?: Date;
  lt?: Date;
}

/**
 * Parse `AdminListArgs.ids` (checked-rows selection) into distinct positive
 * integers for an `id IN (...)` filter. Returns `undefined` when there is no
 * usable selection, so a caller can do `if (picked) where.id = { in: picked }`
 * and otherwise export the whole filtered set. Non-numeric or ≤ 0 entries are
 * dropped rather than throwing — a stray value must not fail the export.
 */
export function numericIds(ids?: readonly string[]): number[] | undefined {
  if (!ids?.length) return undefined;
  const out = new Set<number>();
  for (const raw of ids) {
    const n = Number(raw);
    if (Number.isInteger(n) && n > 0) out.add(n);
  }
  return out.size ? [...out] : undefined;
}

/**
 * Resolve a preset to a half-open [gte, lt) window.
 *
 * HALF-OPEN ON PURPOSE. `<= endOfDay` requires inventing the last representable
 * instant of a day, and whatever you pick (23:59:59, .999, .999999) silently
 * drops rows in the gap once the column's precision changes. `< nextMidnight`
 * has no gap at any precision.
 *
 * Computed in the SERVER's zone, matching what the admin sees in the UI's
 * "this month" label. A UTC-fixed window would show a Riyadh admin a "today"
 * that started at 3am.
 */
export function resolveDateWindow(
  preset: DatePreset,
  from?: string,
  to?: string,
  now: Date = new Date(),
): DateWindow {
  const startOfDay = (d: Date): Date =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d: Date, n: number): Date =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

  switch (preset) {
    case DatePreset.all:
      return {};

    case DatePreset.today:
      return { gte: startOfDay(now), lt: addDays(startOfDay(now), 1) };

    case DatePreset.yesterday:
      return { gte: addDays(startOfDay(now), -1), lt: startOfDay(now) };

    case DatePreset.this_week: {
      // Week starts Monday. Sunday (getDay() === 0) belongs to the week that
      // began six days earlier, not to the one starting tomorrow.
      const dow = (now.getDay() + 6) % 7;
      const start = addDays(startOfDay(now), -dow);
      return { gte: start, lt: addDays(start, 7) };
    }

    case DatePreset.this_month: {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return { gte: start, lt: new Date(now.getFullYear(), now.getMonth() + 1, 1) };
    }

    // Today counts as day 90, same as the reports' "Last 90 days".
    case DatePreset.last_90:
      return { gte: addDays(now, -89), lt: addDays(now, 1) };

    case DatePreset.this_year:
      return {
        gte: new Date(now.getFullYear(), 0, 1),
        lt: new Date(now.getFullYear() + 1, 0, 1),
      };

    // `custom_date` is the same window logic as `custom` — the frontend just
    // pins the picker to a bare date (no time field shown) for it. A bare
    // "YYYY-MM-DD" is already handled below as a whole day.
    case DatePreset.custom:
    case DatePreset.custom_date: {
      const w: DateWindow = {};
      // Accepts a bare "YYYY-MM-DD" or "YYYY-MM-DD HH:mm" (the UI now lets an
      // admin pin an exact time, defaulting to start/end of day when they
      // don't touch it). Invalid input degrades to "no bound" rather than to
      // Invalid Date, which Prisma would turn into a 500 on a user-typed string.
      const parse = (s: string): Date | undefined => {
        const d = new Date(s.length > 10 ? s.replace(' ', 'T') : `${s}T00:00:00`);
        return Number.isNaN(d.getTime()) ? undefined : d;
      };
      if (from) {
        const d = parse(from);
        if (d) w.gte = d;
      }
      if (to) {
        const d = parse(to);
        if (d) {
          // A bare date's implicit "whole day" still bumps a full day; an
          // explicit time only needs to clear its own minute so that minute
          // is included under the half-open bound.
          w.lt = to.length > 10 ? new Date(d.getTime() + 60_000) : addDays(d, 1);
        }
      }
      return w;
    }
  }
}

/** Human label for the window, shown under the export dialog's date row. */
export function describeWindow(w: DateWindow): string {
  const fmt = (d: Date): string =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate(),
    ).padStart(2, '0')}`;
  if (!w.gte && !w.lt) return 'All time';
  const last = w.lt ? new Date(w.lt.getTime() - 1) : undefined;
  if (w.gte && last) return `${fmt(w.gte)} → ${fmt(last)}`;
  if (w.gte) return `${fmt(w.gte)} → …`;
  return `… → ${fmt(last!)}`;
}

/**
 * Clamp a requested page against the real total.
 *
 * "User edited the URL to page=99 and there are 4 pages" must land on page 1
 * with data, not on a correct-but-useless empty table. Returning `clamped` lets
 * the client rewrite the URL so a reload doesn't repeat the surprise.
 *
 * Deliberately NOT clamped to the LAST page: a bookmark to page 99 of a list
 * that shrank means the bookmark is stale, and page 1 is the honest answer to
 * "that page no longer exists".
 */
export function paginate(
  args: Pick<AdminListArgs, 'page' | 'perPage'>,
  total: number,
): { skip: number; take: number; info: Omit<PageInfoModel, never> } {
  const perPage = args.perPage;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const requested = Math.min(Math.max(1, args.page), MAX_PAGE);
  const clamped = requested > totalPages;
  const page = clamped ? 1 : requested;
  const skip = (page - 1) * perPage;

  return {
    skip,
    take: perPage,
    info: {
      page,
      perPage,
      total,
      totalPages,
      from: total === 0 ? 0 : skip + 1,
      to: Math.min(skip + perPage, total),
      clamped,
    },
  };
}

/**
 * Map a whitelisted sort key to a Prisma orderBy.
 *
 * The whitelist is the security boundary: an unrecognised key falls back to the
 * default instead of reaching the query, so no client can order by an
 * unindexed column and no string ever reaches `orderBy` unvalidated.
 */
export function orderBy<T extends Record<string, unknown>>(
  map: Record<string, (dir: 'asc' | 'desc') => T>,
  key: string | undefined,
  dir: 'asc' | 'desc',
  fallback: string,
): T {
  const build = (key && map[key]) || map[fallback];
  return build(dir);
}
