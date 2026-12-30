"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * The app-wide dropdown: glassy, blurry, rounded (never the browser-basic
 * look). Renders the panel under an anchor wrapper, aligned to the logical
 * end edge so it mirrors automatically in RTL. Closes on outside click and
 * Escape.
 */
/** Grace period before a hover-opened panel closes, so the cursor can travel
 *  from the trigger to the panel across the gap without it vanishing. */
const HOVER_CLOSE_MS = 160;

export function GlassDropdown({
  trigger,
  children,
  open,
  onOpenChange,
  panelClassName,
  align = "end",
  openOnHover = false,
  side = "bottom",
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => React.ReactNode;
  children: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  panelClassName?: string;
  align?: "start" | "end";
  /**
   * Open on pointer hover as well as click. Only honoured for devices that
   * actually hover — on touch, `pointerenter` fires on tap and would make the
   * panel open and immediately re-close against the click handler.
   */
  openOnHover?: boolean;
  /** "top" for a trigger in a pop-up footer, where a panel below gets cut off. */
  side?: "top" | "bottom";
}) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const closeTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );

  const canHover = () =>
    typeof window !== "undefined" &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  const hoverProps = openOnHover
    ? {
        onPointerEnter: () => {
          if (!canHover()) return;
          if (closeTimer.current) clearTimeout(closeTimer.current);
          onOpenChange(true);
        },
        onPointerLeave: () => {
          if (!canHover()) return;
          if (closeTimer.current) clearTimeout(closeTimer.current);
          closeTimer.current = setTimeout(() => onOpenChange(false), HOVER_CLOSE_MS);
        },
      }
    : {};

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) onOpenChange(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onOpenChange]);

  return (
    <div ref={rootRef} className="relative inline-flex" {...hoverProps}>
      {trigger({ open, toggle: () => onOpenChange(!open) })}
      {open && (
        <div
          role="menu"
          className={cn(
            "cs-glass cs-pop absolute z-[70] min-w-44 rounded-2xl p-1.5",
            // Transparent bridge across the trigger→panel gap so hovering
            // through it never drops the panel.
            "before:absolute before:inset-x-0 before:h-2 before:content-['']",
            side === "top" ? "bottom-full mb-2 before:-bottom-2" : "top-full mt-2 before:-top-2",
            align === "end" ? "end-0" : "start-0",
            panelClassName,
          )}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/** Standard row inside a GlassDropdown. */
export function DropdownItem({
  onClick,
  icon,
  children,
  tone = "default",
  active = false,
}: {
  onClick?: () => void;
  icon?: React.ReactNode;
  children: React.ReactNode;
  tone?: "default" | "danger";
  active?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-[13px] font-semibold transition-colors",
        tone === "danger"
          ? "text-danger hover:bg-danger/10"
          : active
            ? "bg-[var(--brand-soft)] text-[var(--brand)]"
            : "text-[var(--text-body)] hover:bg-[var(--surface-sunken)] hover:text-[var(--text-heading)]",
      )}
    >
      {icon && <span className="flex w-4 shrink-0 justify-center">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  );
}

export function DropdownDivider() {
  return <div className="mx-2 my-1.5 h-px bg-[var(--border-default,var(--border))]" />;
}
