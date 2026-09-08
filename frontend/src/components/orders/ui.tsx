"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Primitives shared by the six cards of the order view.
 *
 * They live here for the same reason `table/cells.tsx` exists: a card header
 * written once per section is six headers that drift in padding, weight and
 * casing until the page looks assembled rather than designed. The order view is
 * the densest screen in the dashboard and the one an agent stares at all day —
 * it is exactly the screen where that drift shows.
 */

/**
 * A section card.
 *
 * `actions` sits on the header row, at the end, and is where every section's
 * buttons go — "Add Primary", "Add New Call", the two Totals editors. Putting
 * them in the body instead pushes the content down and makes the button
 * position depend on how much content there is.
 */
export function Card({
  title,
  icon,
  actions,
  children,
  className,
  bodyClassName,
  fill = true,
}: {
  title: React.ReactNode;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  /**
   * `h-full` — stretch to the height of the surrounding GRID CELL. This is
   * what makes two cards in one grid row end flush (the order view's whole
   * layout depends on it): a grid already stretches its items, but a card
   * whose height is content-driven ignores that and leaves the shorter of a
   * pair floating with a gap under it.
   *
   * ▲ SET `fill={false}` WHEN THE CARD IS NOT IN A GRID — a plain vertical
   *   stack (`space-y-*`), a single column, a form with several cards one
   *   under another. Outside a grid, `h-full` resolves against the nearest
   *   ancestor with a DEFINITE height (a scrollable panel, say), so EVERY
   *   card in the stack tries to be that panel's full height and each pushes
   *   the next one below the fold — the exact bug this flag exists to
   *   prevent: a form that renders correctly in the DOM (every field is
   *   there) and looks broken on screen (only the first card is visible,
   *   the rest scrolled out of view behind a scrollbar nobody expects).
   */
  fill?: boolean;
}) {
  return (
    <section
      className={cn(
        "flex flex-col overflow-hidden rounded-[var(--radius-lg)]",
        "border border-[var(--border)] bg-[var(--surface)]",
        fill && "h-full",
        className,
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-strong)]">
          {icon && <span className="text-[var(--text-muted)]">{icon}</span>}
          {title}
        </h2>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </header>
      {/* `min-w-0`: body is a flex item of the `flex-col` section; without it a
          wide child (a data table, a long field row) stretches the whole card
          past its grid cell on a narrow screen instead of scrolling inside. */}
      <div className={cn(fill && "flex-1", "min-w-0 p-4", bodyClassName)}>
        {children}
      </div>
    </section>
  );
}

/**
 * The small solid button used for a card's own actions.
 *
 * SOLID, not a text link: these sit on a header row beside a title, and a bare
 * word there reads as part of the heading. Matches the Actions column on the
 * product list, which was made solid for the same reason.
 */
export function CardButton({
  children,
  onClick,
  disabled,
  tone = "primary",
  icon,
  title,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?:
    | "primary"
    | "accent"
    | "muted"
    | "danger"
    | "sky"
    | "emerald"
    | "violet"
    | "amber"
    | "rose";
  icon?: React.ReactNode;
  title?: string;
}) {
  const tones: Record<string, string> = {
    primary: "bg-primary-600 text-white hover:brightness-110",
    accent: "bg-success text-white hover:brightness-110",
    muted:
      "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-muted)]",
    danger: "bg-danger text-white hover:brightness-110",
    // The four below carry the SAME colour as their concept's tile on the
    // Totals card — sky = up-sell, emerald = cross-sell, violet = an edit
    // (matching the "lift" a line edit ultimately affects), amber = the
    // customer-facing final figure a price edit moves. One palette across both
    // sections is what lets an agent recognise "this button touches revenue
    // lift" by colour before reading the label.
    sky: "border border-sky-500/40 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:bg-sky-500/10 dark:text-sky-300 dark:hover:bg-sky-500/20",
    emerald:
      "border border-emerald-500/40 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20",
    violet:
      "border border-violet-500/40 bg-violet-50 text-violet-700 hover:bg-violet-100 dark:bg-violet-500/10 dark:text-violet-300 dark:hover:bg-violet-500/20",
    amber:
      "border border-amber-500/40 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20",
    // Matches the Free Gifts tile on Totals.
    rose: "border border-rose-500/40 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-[var(--radius-md)] px-2 text-xs font-semibold transition",
        "disabled:cursor-not-allowed disabled:opacity-50",
        tones[tone],
      )}
    >
      {icon}
      {children}
    </button>
  );
}

/**
 * Initials in a coloured disc — the actor on a call card and on a timeline row.
 *
 * The colour is DERIVED FROM THE NAME, not random and not stored: the same
 * agent is the same colour on every row of every order, which is what makes a
 * timeline scannable without reading a single name. A random colour per render
 * would reshuffle on every refetch.
 */
const AVATAR_TONES = [
  "bg-[#6366f1]",
  "bg-[#0ea5e9]",
  "bg-[#10b981]",
  "bg-[#f59e0b]",
  "bg-[#ef4444]",
  "bg-[#8b5cf6]",
  "bg-[#14b8a6]",
  "bg-[#ec4899]",
];

export function Avatar({
  name,
  size = 32,
}: {
  name: string | null;
  size?: number;
}) {
  const label = (name ?? "?").trim() || "?";
  let hash = 0;
  for (let i = 0; i < label.length; i += 1) {
    hash = (hash * 31 + label.charCodeAt(i)) % 100000;
  }
  const initials = label
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white",
        AVATAR_TONES[hash % AVATAR_TONES.length],
      )}
    >
      {initials}
    </span>
  );
}

/**
 * ONE ticker for the whole page.
 *
 * The order view renders fifty-odd relative timestamps — call cards and
 * timeline rows. Fifty `setInterval`s each waking on their own schedule is
 * fifty timers and fifty independent re-renders a minute; one shared store
 * wakes once and React re-reads every subscriber in a single pass.
 *
 * It is also what lets `RelativeTime` avoid setState-in-effect entirely:
 * `useSyncExternalStore` subscribes, and `getServerSnapshot` returns 0 so the
 * server and the first client render agree.
 */
const clock = (() => {
  let listeners: Array<() => void> = [];
  let timer: ReturnType<typeof setInterval> | null = null;
  let tick = 0;

  return {
    subscribe(fn: () => void): () => void {
      listeners.push(fn);
      // The interval exists only while something is on screen — a dashboard tab
      // left open on another page must not keep waking the event loop.
      if (!timer) {
        timer = setInterval(() => {
          tick += 1;
          for (const l of listeners) l();
        }, 60_000);
      }
      return () => {
        listeners = listeners.filter((l) => l !== fn);
        if (listeners.length === 0 && timer) {
          clearInterval(timer);
          timer = null;
        }
      };
    },
    snapshot: (): number => tick,
    /**
     * 0 on the server AND on the first client render. A relative time computed
     * during SSR is already wrong when it arrives and produces a hydration
     * mismatch React reports as an error on a page that is otherwise fine — so
     * the first paint is the absolute date and the relative form replaces it
     * once mounted.
     */
    serverSnapshot: (): number => 0,
  };
})();

function relative(date: Date): string {
  const diff = Date.now() - date.getTime();
  const abs = Math.abs(diff);
  const steps: Array<[limit: number, divisor: number, unit: Intl.RelativeTimeFormatUnit]> = [
    [60_000, 1_000, "second"],
    [3_600_000, 60_000, "minute"],
    [86_400_000, 3_600_000, "hour"],
    [2_592_000_000, 86_400_000, "day"],
    [31_536_000_000, 2_592_000_000, "month"],
    [Infinity, 31_536_000_000, "year"],
  ];
  const [, divisor, unit] = steps.find(([limit]) => abs < limit)!;
  return new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }).format(
    -Math.round(diff / divisor),
    unit,
  );
}

/** "3 minutes ago", with the exact timestamp in the tooltip. */
export function RelativeTime({ value }: { value: string }) {
  const tick = React.useSyncExternalStore(
    clock.subscribe,
    clock.snapshot,
    clock.serverSnapshot,
  );
  const date = React.useMemo(() => new Date(value), [value]);

  return (
    <time dateTime={date.toISOString()} title={date.toLocaleString()}>
      {/* tick 0 is the server / pre-mount render — see serverSnapshot. */}
      {tick === 0 && typeof window === "undefined"
        ? date.toLocaleDateString()
        : relative(date)}
    </time>
  );
}

/** A muted em-dash. One place, so "not set" looks identical everywhere. */
export function Empty() {
  return <span className="text-[var(--text-muted)]">—</span>;
}

/**
 * 36px, not the 44px the rest of the dashboard uses.
 *
 * This card carries nine fields beside a six-tile Totals card, and the two have
 * to end flush in the same grid row. Four pixels a row over five rows plus the
 * tighter gaps below is what closes that difference — without dropping a field
 * or shrinking the text, both of which would cost the agent something real.
 */
export const INPUT =
  "h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm text-[var(--text)] outline-none transition focus:border-primary-500 focus:ring-2 focus:ring-[var(--ring)]/30 disabled:cursor-not-allowed disabled:bg-[var(--surface-muted)] disabled:text-[var(--text-muted)]";

/**
 * A labelled field.
 *
 * REQUIRED is marked, optional is not. The inverse — tagging every optional
 * field with the word "optional" — is what this used to do, and on a form where
 * most fields are optional it prints the same word six times and buries the two
 * that actually matter. An asterisk on the two is one glyph and one meaning.
 */
export function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-0.5 flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
        {label}
        {required && (
          <span aria-hidden="true" className="text-danger">
            *
          </span>
        )}
      </span>
      {children}
    </label>
  );
}
