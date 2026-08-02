"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n, type MessageKey } from "@/lib/i18n";

/**
 * The three guarantees — a segmented tray.
 *
 * THIRD ATTEMPT, AND THE FIRST ONE THAT WORKS. v1 gave each guarantee a
 * bordered tile with a stacked icon-over-label: the icon-circle-over-label row
 * the whole category ships, and ~80px for information that is reassurance, not
 * a decision input. v2's first pass squashed that into a hairline-divided strip
 * of three cells, which was shorter but read as an afterthought — three
 * outlines with nothing in them, and labels long enough to be cut off mid-word.
 *
 * This version is a TRAY: one sunken container, three cells that lift onto the
 * surface on hover/focus, and the icon in a small brand-tinted tile so each
 * item has something to look at. It reads as one object with three parts rather
 * than three boxes that happen to be adjacent, and it rhymes with the sheet's
 * own inline fact rows.
 *
 * THE COPY IS SHORTER ON PURPOSE. "Named account manager" cannot fit a third of
 * this column at any width worth having, and a guarantee that reads "Named
 * account mana…" reassures nobody. The strip uses two-word forms; the full
 * sentence is still one hover away, and the long labels stay in the dictionary
 * for the layout that has room to stack them.
 *
 * The DETAIL still costs zero layout height. On md+ it floats over the gallery
 * on hover/focus; below md the float would be unusable on touch, so it degrades
 * to a real disclosure — ONE tap expands a line beneath the strip.
 *
 * That "one tap" needed work. Hover intent and tap were both wired to the same
 * element, and on touch the browser synthesises pointerenter BEFORE click: the
 * enter opened the panel, then the click read it as already-open and toggled it
 * shut, so the first tap appeared to do nothing and only the second "worked".
 * The fix is to ignore hover entirely for touch pointers (`e.pointerType`),
 * which leaves the mouse behaviour untouched.
 *
 * Copy is B2B on purpose. "Easy Returns" and "Dedicated Support" are retail
 * register; a seller comparing suppliers wants to know who carries the risk and
 * who picks up the phone.
 */
const ITEMS: { id: string; title: MessageKey; body: MessageKey; icon: React.ReactNode }[] = [
  {
    id: "price",
    title: "product.assurePriceShort",
    body: "product.assurePriceBody",
    icon: (
      <>
        <line x1="12" y1="1.5" x2="12" y2="22.5" />
        <path d="M17 5.5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
      </>
    ),
  },
  {
    id: "returns",
    title: "product.assureReturnsShort",
    body: "product.assureReturnsBody",
    icon: (
      <>
        <path d="M3 12a9 9 0 1 0 3-6.7" />
        <path d="M3 4v5h5" />
      </>
    ),
  },
  {
    id: "support",
    title: "product.assureSupportShort",
    body: "product.assureSupportBody",
    icon: (
      <>
        <path d="M12 15a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
        <path d="M5 20.5c1.6-2.8 4-4.2 7-4.2s5.4 1.4 7 4.2" />
      </>
    ),
  },
];

export function Assurance({ className }: { className?: string }) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState<string | null>(null);

  return (
    <div className={className}>
      <div className="flex items-stretch gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-1">
        {ITEMS.map((item) => {
          const isOpen = open === item.id;
          return (
            <div key={item.id} className="relative min-w-0 flex-1">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`assure-${item.id}`}
                onClick={() => setOpen(isOpen ? null : item.id)}
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") setOpen(item.id);
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType === "mouse") {
                    setOpen((v) => (v === item.id ? null : v));
                  }
                }}
                onFocus={(e) => {
                  // Focus follows a tap too, and re-opening here would resurrect
                  // the same double-tap bug. Keyboard focus only.
                  if (e.currentTarget.matches(":focus-visible")) setOpen(item.id);
                }}
                className={cn(
                  "flex h-full w-full items-center gap-2 rounded-[var(--radius-xs)] px-2 py-1.5 text-start transition-colors",
                  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--ring)]",
                  isOpen
                    ? "bg-[var(--surface)] text-[var(--text-heading)] shadow-[var(--shadow-xs)]"
                    : "text-[var(--text-body)] hover:bg-[var(--surface)] hover:text-[var(--text-heading)]",
                )}
              >
                <span
                  aria-hidden="true"
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-[6px] bg-[color-mix(in_srgb,var(--brand)_13%,transparent)] text-[var(--brand)]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-3.5 w-3.5"
                  >
                    {item.icon}
                  </svg>
                </span>
                <span className="min-w-0 text-[11px] font-bold leading-tight">
                  {t(item.title)}
                </span>
              </button>

              {/* md+ : floats over the gallery, costs no layout height. */}
              <div
                id={`assure-${item.id}`}
                role="tooltip"
                hidden={!isOpen}
                className="absolute bottom-full left-1/2 z-30 mb-2 hidden w-56 -translate-x-1/2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] p-3 text-[11.5px] leading-relaxed text-[var(--text-body)] shadow-[var(--shadow-lg)] md:block"
              >
                {t(item.body)}
              </div>
            </div>
          );
        })}
      </div>

      {/* < md : the same copy, in flow. Rendered once, below the strip, so a
          tap expands beneath all three cells instead of inside one of them. */}
      {open && (
        <p className="mt-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2 text-[11.5px] leading-relaxed text-[var(--text-body)] md:hidden">
          {t(ITEMS.find((i) => i.id === open)!.body)}
        </p>
      )}
    </div>
  );
}
