/**
 * Holiday mode (Christmas / New Year).
 *
 * One switch: NEXT_PUBLIC_FESTIVE_THEME=on in .env. Unset, "off" or anything else
 * means the site renders exactly as it does the rest of the year. Every festive
 * element in the app is mounted behind this constant, and `festive.css` only
 * targets `fx-*` classes and `html.festive`, so off leaves nothing behind.
 *
 * It is a NEXT_PUBLIC_ value: `next build` inlines it, so changing it needs a
 * rebuild (`docker compose up -d --build frontend products-frontend`) and, in
 * development, a restart of `npm run dev`.
 *
 * Twin file: the dashboard app and products-frontend carry identical copies of
 * this file and of components/festive/.
 */
export const FESTIVE = process.env.NEXT_PUBLIC_FESTIVE_THEME === "on";

export type YearMoment =
  | { kind: "days"; year: number; days: number }
  | { kind: "clock"; year: number; clock: string }
  | { kind: "arrived"; year: number };

/** What the calendar says right now, in the visitor's own timezone. */
export function yearMoment(now: Date): YearMoment | null {
  const month = now.getMonth();
  const date = now.getDate();
  if (month === 0 && date <= 14) return { kind: "arrived", year: now.getFullYear() };
  if (month !== 11) return null;

  const year = now.getFullYear() + 1;
  if (date < 31) return { kind: "days", year, days: 32 - date };

  const left = Math.max(0, Math.floor((new Date(year, 0, 1).getTime() - now.getTime()) / 1000));
  const two = (n: number): string => String(n).padStart(2, "0");
  const clock = [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60].map(two).join(":");
  return { kind: "clock", year, clock };
}

export function yearMomentLabel(m: YearMoment, locale: string): string {
  const ar = locale === "ar";
  if (m.kind === "arrived") return ar ? `سنة ${m.year} سعيدة` : `Happy New Year ${m.year}`;
  if (m.kind === "clock") return ar ? `${m.year} بعد ${m.clock}` : `${m.year} in ${m.clock}`;
  // Intl picks the right Arabic plural (يومان / أيام / يومًا) for us.
  const days = new Intl.NumberFormat(ar ? "ar-u-nu-latn" : "en", {
    style: "unit",
    unit: "day",
    unitDisplay: "long",
  }).format(m.days);
  return ar ? `${days} على ${m.year}` : `${days} to ${m.year}`;
}
