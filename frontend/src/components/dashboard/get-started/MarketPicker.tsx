"use client";

import * as React from "react";
import Image from "next/image";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { markets, MARKET_STORAGE_KEY, type Market } from "@/lib/dashboard/get-started";

/**
 * "Pick your market" — a horizontal row of country boxes.
 *
 * It is a RADIOGROUP, not a row of buttons. The question has exactly one answer
 * and the answer controls what the rest of the page shows, which is what a
 * radiogroup means; the payoff is that arrow keys move between markets and
 * screen readers announce "3 of 6, selected" without any of that being hand
 * rolled.
 *
 * The choice persists to localStorage. A seller who picks Saudi Arabia and
 * comes back tomorrow is still selling in Saudi Arabia — asking again every
 * visit would make the page feel like a form rather than a home.
 */
export function MarketPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (code: string) => void;
}) {
  const { locale, t } = useI18n();
  const list = React.useMemo(() => markets(locale), [locale]);
  const refs = React.useRef<Array<HTMLButtonElement | null>>([]);

  /**
   * Roving-tabindex keyboard nav. `dir` is read from the document rather than
   * assumed, because in RTL the ArrowRight key must move to the PREVIOUS item —
   * arrows are physical, the list is logical, and getting this backwards is the
   * classic RTL keyboard bug.
   */
  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    const rtl = document.documentElement.dir === "rtl";
    let next: number | null = null;
    if (e.key === "ArrowRight") next = index + (rtl ? -1 : 1);
    else if (e.key === "ArrowLeft") next = index + (rtl ? 1 : -1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = list.length - 1;
    if (next === null) return;
    e.preventDefault();
    const clamped = (next + list.length) % list.length;
    refs.current[clamped]?.focus();
    onChange(list[clamped].code);
  };

  return (
    <div
      role="radiogroup"
      aria-label={t("gs.marketTitle")}
      /*
       * A GRID that spans the full width, not a scroll row.
       *
       * The scroll row sized each box to its content, so six boxes occupied
       * ~820px of 1155px and the section trailed off into a third of a screen
       * of nothing. It also clipped: `overflow-x-auto` establishes a scroll
       * container, which crops anything drawn outside the content box — the
       * selected tick in the corner and the brand shadow under a hover both got
       * sliced off. Nothing here overflows now, so nothing gets cut.
       *
       * Six equal columns divide the width exactly, and the boxes carry a
       * second line so the extra room becomes content rather than the "big box,
       * small text" emptiness that comes from just stretching a chip.
       */
      className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6"
    >
      {list.map((m, i) => (
        <MarketBox
          key={m.code}
          ref={(el) => {
            refs.current[i] = el;
          }}
          market={m}
          codLabel={t("gs.marketCod")}
          selected={value === m.code}
          // Roving tabindex: exactly one box is in the tab order.
          tabIndex={value === m.code || (value === null && i === 0) ? 0 : -1}
          onSelect={() => onChange(m.code)}
          onKeyDown={(e) => onKeyDown(e, i)}
        />
      ))}
    </div>
  );
}

const MarketBox = React.forwardRef<
  HTMLButtonElement,
  {
    market: Market;
    selected: boolean;
    tabIndex: number;
    codLabel: string;
    onSelect: () => void;
    onKeyDown: (e: React.KeyboardEvent) => void;
  }
>(function MarketBox({ market, selected, tabIndex, codLabel, onSelect, onKeyDown }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      role="radio"
      aria-checked={selected}
      tabIndex={tabIndex}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      className={cn(
        // `w-full` + the grid column is what makes these fill the row evenly.
        "cs-market-box group relative flex w-full flex-col items-center gap-2 rounded-[var(--radius-lg,14px)] border px-3 py-4 outline-none transition-colors duration-200",
        "focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
        selected
          ? "border-transparent text-white shadow-[var(--shadow-brand)]"
          : "border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-muted)] hover:border-[var(--brand)]/45 hover:text-[var(--text-heading)]",
      )}
      style={selected ? { background: "var(--brand-grad)" } : undefined}
    >
      {/* Fixed 46×32 frame with object-cover: flags have wildly different
          aspect ratios (Qatar's is 11:28), and letting each set its own size
          makes the row visibly ragged. */}
      <span className="relative block h-8 w-[46px] shrink-0 overflow-hidden rounded-[4px] shadow-[0_1px_4px_rgba(0,0,0,.25)]">
        <Image src={market.flag} alt="" fill sizes="46px" className="object-cover" />
      </span>

      <span className="flex min-w-0 flex-col items-center gap-0.5">
        <span className="truncate text-[13.5px] font-extrabold leading-none">{market.short}</span>
        {/* The second line is what turns a stretched chip into a box worth its
            width. It states coverage we already publish — cash-on-delivery
            across all six GCC markets — not a per-country claim invented here. */}
        <span
          className={cn(
            "truncate text-[10px] font-semibold uppercase tracking-[.05em]",
            selected ? "text-white/70" : "text-[var(--text-faint)]",
          )}
        >
          {codLabel}
        </span>
      </span>

      {/* Selected tick, inset rather than hung outside the border — a negative
          offset is the thing that gets clipped the moment any ancestor scrolls
          or hides overflow. */}
      {selected && (
        <span
          aria-hidden
          className="absolute end-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-white text-[10px] font-black text-[var(--brand)] shadow"
        >
          ✓
        </span>
      )}
      <span className="sr-only">{market.name}</span>
    </button>
  );
});

/**
 * The persisted market, as an external store.
 *
 * `useSyncExternalStore` rather than `useState` + an effect, because
 * localStorage IS an external store and this is the hook built for reading one
 * during render without tearing. It buys three things at once:
 *
 *  - No hydration mismatch: `getServerSnapshot` returns null, so the SSR HTML
 *    and the first client render agree, and React swaps in the stored value
 *    during hydration instead of after a second render pass.
 *  - No setState-in-effect (which is what the previous version was, and what
 *    React's lint rule correctly flags as a cascading render).
 *  - Cross-tab sync for free: the `storage` event fires in OTHER tabs, so
 *    picking Kuwait in one tab updates the page open in another.
 */
const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  // `storage` covers other tabs; `listeners` covers this one, since the
  // storage event deliberately does not fire in the tab that wrote the value.
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * In-memory fallback for when localStorage throws (private mode, storage
 * disabled, quota). Without it the picker would be unusable in those browsers,
 * not merely unpersisted: `select` would write nothing, the snapshot would stay
 * null, and clicking a market would never select it.
 */
let memoryMarket: string | null = null;

function getSnapshot(): string | null {
  try {
    return localStorage.getItem(MARKET_STORAGE_KEY) ?? memoryMarket;
  } catch {
    return memoryMarket;
  }
}

/** Server has no storage; null keeps SSR and first client render identical. */
function getServerSnapshot(): string | null {
  return null;
}

export function useStoredMarket(): [string | null, (code: string) => void] {
  const market = React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const select = React.useCallback((code: string) => {
    memoryMarket = code;
    try {
      localStorage.setItem(MARKET_STORAGE_KEY, code);
    } catch {
      /* persisted for this tab only — see memoryMarket */
    }
    for (const l of listeners) l();
  }, []);

  return [market, select];
}
