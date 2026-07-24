"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n, type MessageKey } from "@/lib/i18n";

/**
 * The three guarantees, with their detail.
 *
 * The reference puts these in a row of collapsing accordions, which means
 * reading one pushes the entire page down. Here the detail lives in a panel
 * that floats OVER the gallery on hover/focus, so it costs zero vertical space
 * — which is what lets the whole buy box stay inside one laptop fold.
 *
 * Below `md` the float would be unusable on touch, so it degrades to a real
 * disclosure: ONE tap expands in place.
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
    title: "product.assurePrice",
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
    title: "product.assureReturns",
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
    title: "product.assureSupport",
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
    <div className={cn("grid grid-cols-3 gap-2", className)}>
      {ITEMS.map((item) => {
        const isOpen = open === item.id;
        return (
          <div key={item.id} className="relative">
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
                "flex h-full w-full flex-col items-center gap-1.5 rounded-[var(--radius-sm)] border px-2 py-3 text-center transition",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                isOpen
                  ? "border-[var(--brand)] bg-[var(--brand-soft)] dark:bg-[var(--surface-muted)]"
                  : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]",
              )}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5 text-[var(--brand)]"
                aria-hidden="true"
              >
                {item.icon}
              </svg>
              <span className="text-[11px] font-semibold leading-tight text-[var(--text-body)]">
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

      {/* < md : the same copy, in flow. Rendered once, spanning the row, so a
          tap expands beneath the three buttons instead of inside one of them. */}
      {open && (
        <p className="col-span-3 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-[12px] leading-relaxed text-[var(--text-body)] md:hidden">
          {t(ITEMS.find((i) => i.id === open)!.body)}
        </p>
      )}
    </div>
  );
}
