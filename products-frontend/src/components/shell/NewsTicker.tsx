"use client";

/**
 * شريط إخباري — the live news strip above the navbar.
 *
 * Content comes from /ticker.json (all locales in one file, editable without a
 * deploy). Rendered as a seamless infinite marquee: the item list is duplicated
 * and translated -50%, so the loop point is invisible. Colors are restrained to
 * the two brand hues only — a colored dot separator and the highlight tint —
 * per the "1-2 colors max, don't make it trash" rule.
 *
 * Respects prefers-reduced-motion (the strip stands still) and pauses on hover
 * so items are readable the moment a reader shows intent.
 */
import * as React from "react";
import { useI18n, type Locale } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { FESTIVE } from "@/lib/festive";

interface TickerItem {
  en: string;
  ar: string;
  ru: string;
  highlight?: "brand" | "accent";
}

const FESTIVE_ITEM: TickerItem = {
  en: "Happy New Year from YallahSell — may your best sellers sell out",
  ar: "سنة جديدة سعيدة من يلا سيل — نتمنى لكم مبيعات أكثر",
  ru: "С Новым годом от YallahSell — удачных продаж",
  highlight: "accent",
};

export function NewsTicker() {
  const { locale } = useI18n();
  const [items, setItems] = React.useState<TickerItem[]>([]);

  React.useEffect(() => {
    let alive = true;
    fetch("/ticker.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { items?: TickerItem[] } | null) => {
        if (alive && data?.items?.length) setItems(FESTIVE ? [FESTIVE_ITEM, ...data.items] : data.items);
      })
      .catch(() => {
        /* no ticker is better than a broken strip */
      });
    return () => {
      alive = false;
    };
  }, []);

  if (items.length === 0) return null;

  // Duplicate for the seamless -50% loop.
  const loop = [...items, ...items];

  return (
    <div
      className="relative overflow-hidden border-b border-[var(--border)] bg-[var(--surface)]"
      role="marquee"
      aria-label="News"
    >
      {/* Edge fades so items materialize instead of popping in */}
      <div className="pointer-events-none absolute inset-y-0 start-0 z-10 w-12 bg-gradient-to-r from-[var(--surface)] to-transparent rtl:bg-gradient-to-l" />
      <div className="pointer-events-none absolute inset-y-0 end-0 z-10 w-12 bg-gradient-to-l from-[var(--surface)] to-transparent rtl:bg-gradient-to-r" />

      <div className="cs-ticker-track flex w-max items-center gap-8 py-1.5 hover:[animation-play-state:paused] motion-reduce:animate-none">
        {loop.map((item, i) => (
          <span
            key={i}
            className="flex shrink-0 items-center gap-2 text-[12.5px] font-medium text-[var(--text-muted)]"
            aria-hidden={i >= items.length}
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                item.highlight === "accent"
                  ? "bg-accent-400"
                  : "bg-primary-500",
              )}
            />
            <span
              className={cn(
                item.highlight === "accent"
                  ? "text-accent-600 dark:text-accent-300"
                  : "text-[var(--text)]",
              )}
            >
              {pick(item, locale)}
            </span>
          </span>
        ))}
      </div>

    </div>
  );
}

function pick(item: TickerItem, locale: Locale): string {
  return item[locale] || item.en;
}
