import type { AdminListArgs } from '../admin/admin.args';
import { resolveDateWindow } from '../admin/admin.util';
import { DEFAULT_TIMEZONE } from '../common/datetime/country-timezone';
import { naiveWallClockToInstant } from '../common/datetime/zoned-time';

/**
 * Days and months of Order Purchases are Cairo's, whatever zone the server runs
 * in. Everything is stored in UTC; only the edges of a day are decided here.
 */

type Window = { gte?: Date; lt?: Date };
const two = (n: number): string => String(n).padStart(2, '0');

/** `2026-12-29`, the calendar day it is in Cairo. */
export const cairoDay = (d: Date = new Date()): string =>
  d.toLocaleDateString('en-CA', { timeZone: DEFAULT_TIMEZONE });

/** A DATE column holds a day as UTC midnight. */
export const dayDate = (day: string): Date => new Date(`${day}T00:00:00Z`);

const instant = (wall: string): Date =>
  naiveWallClockToInstant(wall, DEFAULT_TIMEZONE)!;

/** The shared date filter, with its days read in Cairo. */
export function purchaseWindow(
  args: Pick<AdminListArgs, 'datePreset' | 'dateFrom' | 'dateTo'>,
  now: Date = new Date(),
): Window {
  // `resolveDateWindow` works on local clock fields, so it gets Cairo's clock
  // and what it answers is Cairo's clock too.
  const wall = now.toLocaleString('sv-SE', { timeZone: DEFAULT_TIMEZONE });
  const w = resolveDateWindow(
    args.datePreset,
    args.dateFrom,
    args.dateTo,
    new Date(wall.replace(' ', 'T')),
  );
  const back = (d: Date): Date =>
    instant(
      `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`,
    );
  return {
    ...(w.gte ? { gte: back(w.gte) } : {}),
    ...(w.lt ? { lt: back(w.lt) } : {}),
  };
}

/** `deadline` is a calendar day, so a date window becomes days, not instants. */
export function windowDays(w: Window): { gte?: Date; lte?: Date } {
  return {
    gte: w.gte && dayDate(cairoDay(w.gte)),
    lte: w.lt && dayDate(cairoDay(new Date(w.lt.getTime() - 1))),
  };
}

export function windowLabel(w: Window): string {
  if (!w.gte && !w.lt) return 'All time';
  const from = w.gte ? cairoDay(w.gte) : '…';
  const to = w.lt ? cairoDay(new Date(w.lt.getTime() - 1)) : '…';
  return `${from} → ${to}`;
}

/** The last `count` months up to `end`, oldest first, each with its first instant. */
export function cairoMonths(
  end: Date,
  count: number,
): Array<{ month: string; start: Date }> {
  const [y, m] = cairoDay(end).split('-').map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - count + i, 1));
    const month = d.toISOString().slice(0, 7);
    return { month, start: instant(`${month}-01 00:00`) };
  });
}
