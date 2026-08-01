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

/** How long a tip stays up after a tap before dismissing itself. */
const TOUCH_DISMISS_MS = 3500;

/**
 * Open/close wiring shared by every tooltip trigger on the product page.
 *
 * POINTER TYPE DECIDES THE MODEL, not a media query. A media query asks how wide
 * the screen is, which is not the question — a touch laptop is wide and a mouse
 * plugged into a phone is narrow. `e.pointerType` asks what the user actually
 * touched the screen with, which is the only thing that matters here.
 *
 * MOUSE: hover in, hover out. Unchanged.
 *
 * TOUCH: the tip opens on the tap and closes ITSELF after {@link
 * TOUCH_DISMISS_MS}. A finger has no "leave" event, so without this the bubble
 * has no way to go away — it used to ride on the button's focus, which survives
 * the tap and keeps a stale tip floating over the page until something else
 * steals focus. Every tap re-opens and re-arms the countdown, including a tap
 * that lands while a tip is still up, so tapping the same trigger again just
 * shows it again with a fresh clock rather than toggling it shut. Reopening is
 * a plain state flip and the bubble fades via its own transition, so a second
 * look costs nothing.
 *
 * KEYBOARD: focus opens, blur closes — but only for `:focus-visible`, because a
 * tap focuses a button too and that path is already handled above. Letting both
 * fire is how you get a tip that reappears the instant the timer kills it.
 *
 * Escape closes it, from any input.
 */
export function useTooltip<T extends HTMLElement>() {
  const ref = React.useRef<T>(null);
  const [open, setOpen] = React.useState(false);
  const timer = React.useRef<number | null>(null);

  const clearTimer = React.useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  // A pending timeout that outlives the component would set state on an
  // unmounted tree — cheap to prevent, noisy to debug.
  React.useEffect(() => clearTimer, [clearTimer]);

  const close = React.useCallback(() => {
    clearTimer();
    setOpen(false);
  }, [clearTimer]);

  const triggerProps = {
    ref,
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse") return;
      clearTimer();
      setOpen(true);
      timer.current = window.setTimeout(() => {
        timer.current = null;
        setOpen(false);
      }, TOUCH_DISMISS_MS);
    },
    onMouseEnter: () => setOpen(true),
    onMouseLeave: close,
    onFocus: (e: React.FocusEvent<T>) => {
      if (e.currentTarget.matches(":focus-visible")) setOpen(true);
    },
    onBlur: close,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Escape") close();
    },
  };

  return { ref, open, setOpen, close, triggerProps };
}
