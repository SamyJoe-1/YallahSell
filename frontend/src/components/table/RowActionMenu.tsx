"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { useIsMobile } from "./useIsMobile";
import type { RowAction } from "./types";

/**
 * The "Options" overflow menu for a table row.
 *
 * Why a portal and not an `absolute` panel: the Action cell lives inside
 * `RowActionGroup`'s `overflow-hidden` welded pill, which itself sits in the
 * table's `overflow-x-auto` scroller. An in-flow dropdown would be clipped on
 * two axes. This renders to `document.body` with `position: fixed`, measured
 * from the trigger's rect, so it floats above everything regardless of the
 * ancestors' overflow.
 *
 * Two presentations, one component so the action vocabulary never forks:
 *   - desktop: a compact glass dropdown anchored to the trigger, flipping above
 *     when the viewport bottom is close.
 *   - mobile (≤727px, the table's own card breakpoint): a bottom sheet with a
 *     scrim and 48px rows — a thumb target, not a 28px desktop menuitem.
 */

/**
 * The menu keeps the segmented pill's COLOUR vocabulary — the eye should land on
 * a coloured mark, not read seven grey lines. Each row gets a filled tone chip
 * behind its icon (the same fill the button had) plus a tone-tinted label and
 * hover wash. `chip` mirrors RowActionGroup's TONE map 1:1 so "Edit" is the same
 * blue in both places.
 */
type Tone = NonNullable<RowAction<unknown>["tone"]>;
const MENU_TONE: Record<Tone, { chip: string; label: string; hover: string }> = {
  primary: {
    chip: "bg-primary-600 text-white",
    label: "text-primary-700 dark:text-primary-300",
    hover: "hover:bg-primary-600/10 focus-visible:bg-primary-600/10",
  },
  success: {
    chip: "bg-success text-white",
    label: "text-success",
    hover: "hover:bg-success/10 focus-visible:bg-success/10",
  },
  info: {
    chip: "bg-info text-white",
    label: "text-info",
    hover: "hover:bg-info/10 focus-visible:bg-info/10",
  },
  warning: {
    chip: "bg-warning text-primary-950",
    label: "text-[var(--color-warning)]",
    hover: "hover:bg-warning/15 focus-visible:bg-warning/15",
  },
  danger: {
    chip: "bg-danger text-white",
    label: "text-danger",
    hover: "hover:bg-danger/10 focus-visible:bg-danger/10",
  },
  secondary: {
    chip: "bg-[var(--surface-muted)] text-[var(--text)] ring-1 ring-black/10 dark:ring-white/15",
    label: "text-[var(--text-heading)]",
    hover: "hover:bg-[var(--surface-sunken)] focus-visible:bg-[var(--surface-sunken)]",
  },
  default: {
    chip: "bg-neutral-500 text-white",
    label: "text-[var(--text-heading)]",
    hover: "hover:bg-[var(--surface-sunken)] focus-visible:bg-[var(--surface-sunken)]",
  },
};

interface Props<Row> {
  row: Row;
  actions: Array<RowAction<Row>>;
  /** `card` widens the trigger to fill its flex slot, matching sibling buttons. */
  variant: "row" | "card";
  /** Shared segmented-pill button classes from RowActionGroup, so the trigger
   *  welds seamlessly into the group. */
  triggerClassName: string;
}

export function RowActionMenu<Row>({ row, actions, variant, triggerClassName }: Props<Row>) {
  const { t } = useI18n();
  const isMobile = useIsMobile();
  const [open, setOpen] = React.useState(false);
  const [mounted, setMounted] = React.useState(false);
  const btnRef = React.useRef<HTMLButtonElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const [pos, setPos] = React.useState<{ top: number; left: number; width: number; drop: "down" | "up" }>({
    top: 0,
    left: 0,
    width: 0,
    drop: "down",
  });

  React.useEffect(() => setMounted(true), []);

  const place = React.useCallback(() => {
    const b = btnRef.current?.getBoundingClientRect();
    if (!b) return;
    const PANEL_W = 224;
    const GAP = 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Align the panel's end edge to the trigger's end edge (RTL-aware): in LTR
    // that means the right edges line up; in RTL the left edges do.
    const rtl = document.documentElement.dir === "rtl";
    let left = rtl ? b.left : b.right - PANEL_W;
    left = Math.min(Math.max(GAP, left), vw - PANEL_W - GAP);
    const spaceBelow = vh - b.bottom;
    const drop: "down" | "up" = spaceBelow < 240 && b.top > spaceBelow ? "up" : "down";
    setPos({
      top: drop === "down" ? b.bottom + GAP : b.top - GAP,
      left,
      width: PANEL_W,
      drop,
    });
  }, []);

  React.useLayoutEffect(() => {
    if (!open || isMobile) return;
    place();
    const onScroll = () => place();
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open, isMobile, place]);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target) || btnRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Lock body scroll behind the mobile sheet.
  React.useEffect(() => {
    if (!open || !isMobile) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open, isMobile]);

  const visible = actions.filter((a) => !a.hidden?.(row));
  if (visible.length === 0) return null;

  const run = (a: RowAction<Row>) => {
    if (a.disabled?.(row)) return;
    setOpen(false);
    a.onSelect(row);
  };

  const items = (
    <div role="menu" aria-label={t("act.options")} className="flex flex-col">
      {visible.map((a) => {
        const off = a.disabled?.(row) ?? false;
        const hint = a.title?.(row) ?? a.label;
        const tone = MENU_TONE[a.tone ?? "default"];
        return (
          <button
            key={a.key}
            type="button"
            role="menuitem"
            aria-disabled={off || undefined}
            title={hint}
            onClick={() => run(a)}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl text-start font-semibold transition-colors",
              isMobile ? "px-2.5 py-2.5 text-[15px]" : "px-2 py-1.5 text-[13px]",
              tone.label,
              off ? "cursor-not-allowed opacity-45" : tone.hover,
            )}
          >
            {/* The colour cue — a solid tone tile, same fill the segmented
                button carried. This is what the eye catches, not the word. */}
            <span
              className={cn(
                "flex shrink-0 items-center justify-center rounded-lg shadow-[var(--shadow-xs)]",
                isMobile ? "h-9 w-9" : "h-7 w-7",
                tone.chip,
              )}
            >
              {a.icon}
            </span>
            <span className="min-w-0 flex-1 truncate">{a.label}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("act.moreActions")}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          triggerClassName,
          variant === "card" ? "h-9 flex-1 px-2.5 text-[11px]" : "h-7 gap-1 px-2 text-[11px] leading-none",
          // Primary fill — same tone the segmented group uses for its blue
          // actions, so "Options" reads as the main way into a row.
          "bg-primary-600 text-white hover:bg-primary-500 active:bg-primary-700 focus-visible:outline-primary-600",
        )}
      >
        <DotsIcon />
        <span className={variant === "card" ? undefined : "hidden lg:inline"}>{t("act.options")}</span>
      </button>

      {mounted &&
        open &&
        createPortal(
          isMobile ? (
            <div className="fixed inset-0 z-[80] flex items-end">
              <div
                className="cs-popup-scrim absolute inset-0 bg-black/45"
                onClick={() => setOpen(false)}
                aria-hidden
              />
              <div
                ref={panelRef}
                className="cs-glass cs-sheet-in relative z-[1] w-full rounded-t-3xl p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
              >
                <div className="mx-auto mb-1 mt-1.5 h-1 w-9 rounded-full bg-[var(--border)]" />
                <p className="px-3.5 pb-1 pt-1 text-[11px] font-bold uppercase tracking-wide text-[var(--text-body)]">
                  {t("act.options")}
                </p>
                {items}
              </div>
            </div>
          ) : (
            <div
              ref={panelRef}
              style={{
                position: "fixed",
                top: pos.drop === "down" ? pos.top : undefined,
                bottom: pos.drop === "up" ? window.innerHeight - pos.top : undefined,
                left: pos.left,
                width: pos.width,
              }}
              className="cs-glass cs-pop z-[80] rounded-2xl p-1.5"
            >
              {items}
            </div>
          ),
          document.body,
        )}
    </>
  );
}

function DotsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden>
      <circle cx="5" cy="12" r="1.9" />
      <circle cx="12" cy="12" r="1.9" />
      <circle cx="19" cy="12" r="1.9" />
    </svg>
  );
}
