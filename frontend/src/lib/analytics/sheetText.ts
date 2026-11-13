import { delta, liftFraction, num, pct, signed } from "./format";

/**
 * Cell text for the Excel exports, built to read EXACTLY like the cell on the
 * page. An export is a copy of what the report shows — same column names, same
 * information — so a table cell that stacks "5 / 8" over a rate on screen is
 * "5 / 8 · 62.5%" in the sheet, never a re-split set of invented columns.
 */

export type Money = (v: number | string) => string;

/** `5 / 8 · 62.5%` — the numerator over its total, then the rate (a dash when there is no total). */
export const ratio = (n: number, d: number, rate: number): string =>
  `${num(n)} / ${num(d)} · ${d > 0 ? pct(rate) : "—"}`;

/** A rate on its own, dash when there is nothing to divide. */
export const rateOnly = (rate: number, denom: number): string => (denom > 0 ? pct(rate) : "—");

/** `30 · Hold: 25 · Delayed: 0` — the Leads cell. */
export const leadsText = (leads: number, hold: number, delayed: number): string =>
  `${num(leads)} · Hold: ${num(hold)} · Delayed: ${num(delayed)}`;

/** `2 / 3 · Up: 7pc · Cross: 0pc` — the Lift cell. */
export const liftItemsText = (liftOrders: number, leads: number, up: number, cross: number): string =>
  `${num(liftOrders)} / ${num(leads)} · Up: ${num(up)}pc · Cross: ${num(cross)}pc`;

/** `450 ⃁ · Lift: 20 ⃁ · 4.7%` — a revenue cell with the lift line under it. */
export function withLift(m: Money, revenue: number | string, lift: number | string): string {
  const l = Number(lift);
  const f = liftFraction(l, revenue);
  return `${m(revenue)} · Lift: ${m(l)}${f !== null ? ` · ${pct(f)}` : ""}`;
}

/** The change chip on a card (`+12.0%`), empty when the card has none. */
export function change(cur: number, prev: number): string {
  const d = delta(cur, prev);
  return d === null ? "" : signed(d);
}
