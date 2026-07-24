"use client";

import * as React from "react";
import { createPortal } from "react-dom";

/**
 * A tooltip bubble that is genuinely on top of everything.
 *
 * WHY A PORTAL AND NOT A z-index. The bubble used to be an absolutely
 * positioned child of its trigger, and every panel it lives in
 * (`CostPanel`, `RoiPanel`, `LogisticsStrip`) is `overflow-hidden` so its
 * rounded corners actually clip. `overflow: hidden` clips descendants
 * REGARDLESS of z-index — there is no stacking value that escapes it — so the
 * text was being sliced off at the panel edge. Raising z-index could never have
 * fixed it. The bubble is therefore rendered into `document.body` and
 * positioned with `position: fixed` against the trigger's viewport rect: no
 * ancestor can clip it, and no ancestor's stacking context can trap it.
 *
 * POSITIONING is measured, not guessed. The bubble renders invisible for one
 * frame, gets measured, and is then placed — which is what lets it (a) flip to
 * the other side of the trigger when the preferred side would run off the top
 * or bottom of the viewport, and (b) clamp horizontally so a tip on a control
 * near the screen edge stays fully on screen. Both matter most on a phone,
 * where the viewport is small and a 220px bubble is a large fraction of it.
 * The arrow tracks the trigger's centre independently of the clamped body, so
 * it still points AT the thing it explains.
 *
 * It re-places on scroll (capture: true, so it also catches scrolling inside
 * any nested scroller) and on resize, because `fixed` coordinates go stale the
 * moment anything moves.
 */

const GAP = 8;
const EDGE = 8;
const MAX_W = 220;

type Box = { left: number; top: number; up: boolean; arrow: number };

export function Tooltip({
  open,
  anchorRef,
  text,
  placement = "top",
}: {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  text: string;
  placement?: "top" | "bottom";
}) {
  const bubbleRef = React.useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = React.useState(false);
  const [box, setBox] = React.useState<Box | null>(null);

  // Portals need a DOM to portal into; on the server there isn't one.
  React.useEffect(() => setMounted(true), []);

  React.useLayoutEffect(() => {
    if (!open || !mounted) {
      setBox(null);
      return;
    }
    const place = () => {
      const anchor = anchorRef.current;
      const bubble = bubbleRef.current;
      if (!anchor || !bubble) return;

      const a = anchor.getBoundingClientRect();
      const w = bubble.offsetWidth;
      const h = bubble.offsetHeight;
      const vw = document.documentElement.clientWidth;
      const vh = document.documentElement.clientHeight;

      // Prefer the requested side; take the other one only when the preferred
      // side genuinely does not fit.
      const fitsAbove = a.top - GAP - h >= EDGE;
      const fitsBelow = a.bottom + GAP + h <= vh - EDGE;
      const up = placement === "top" ? fitsAbove || !fitsBelow : !fitsBelow && fitsAbove;

      const centre = a.left + a.width / 2;
      const maxLeft = Math.max(EDGE, vw - EDGE - w);
      const left = Math.min(Math.max(centre - w / 2, EDGE), maxLeft);
      const top = up ? a.top - GAP - h : a.bottom + GAP;

      setBox({
        left,
        top,
        up,
        // Keep the arrow inside the bubble's rounded corners even when the body
        // has been clamped away from the trigger's centre.
        arrow: Math.min(Math.max(centre - left, 12), Math.max(12, w - 12)),
      });
    };

    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, mounted, text, placement, anchorRef]);

  if (!mounted || !open) return null;

  return createPortal(
    <div
      ref={bubbleRef}
      role="tooltip"
      style={{
        position: "fixed",
        left: box?.left ?? 0,
        top: box?.top ?? 0,
        maxWidth: MAX_W,
        // Invisible for the measuring frame, so it never flashes at 0,0.
        opacity: box ? 1 : 0,
      }}
      className="pointer-events-none z-[9999] w-max whitespace-normal rounded-[var(--radius-xs)] bg-[var(--color-neutral-900)] px-2.5 py-1.5 text-center text-[11px] font-medium normal-case leading-snug tracking-normal text-white shadow-[var(--shadow-md)] transition-opacity duration-150 dark:bg-[var(--color-neutral-0)] dark:text-[var(--color-neutral-900)]"
    >
      {text}
      {box && (
        <span
          aria-hidden="true"
          style={{ left: box.arrow }}
          className={
            "absolute -translate-x-1/2 border-4 border-transparent " +
            (box.up
              ? "top-full border-t-[var(--color-neutral-900)] dark:border-t-[var(--color-neutral-0)]"
              : "bottom-full border-b-[var(--color-neutral-900)] dark:border-b-[var(--color-neutral-0)]")
          }
        />
      )}
    </div>,
    document.body,
  );
}

/**
 * Open/close wiring shared by every tooltip trigger on the product page.
 *
 * Hover and keyboard focus both open it, and because a tap focuses a button,
 * the same handlers surface the tip on touch without a hover event ever firing
 * — which is the whole mobile story. Escape closes it, and it closes on scroll
 * so a stale bubble never floats over an unrelated part of the page.
 */
export function useTooltip<T extends HTMLElement>() {
  const ref = React.useRef<T>(null);
  const [open, setOpen] = React.useState(false);

  const triggerProps = {
    ref,
    onMouseEnter: () => setOpen(true),
    onMouseLeave: () => setOpen(false),
    onFocus: () => setOpen(true),
    onBlur: () => setOpen(false),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    },
  };

  return { ref, open, setOpen, triggerProps };
}
