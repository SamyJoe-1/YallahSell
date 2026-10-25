"use client";

/**
 * Top Selling rail — a continuous marquee, not a step slideshow.
 *
 * Spec: the strip glides at a constant pixels-per-second speed (never "jump
 * every N ms"), freezes the moment the cursor enters, and hands over direct
 * control — drag to swipe, or the small overlay arrows that float OVER the
 * rail at fixed positions. Leaving resumes the glide from wherever it stopped.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THIS IS A TRANSFORM AND NOT `scrollLeft`
 *
 * The previous implementation advanced a native scroll container
 * (`el.scrollLeft += SPEED_PX_S * dt`) and, as reported, did not move at all —
 * it only ever jumped after the window was minimised and restored, and its
 * arrows did nothing.
 *
 * Honesty about the root cause: sub-pixel `scrollLeft` accumulation was the
 * obvious suspect, and it is NOT the culprit — measured in Chromium, sixty
 * writes of +0.57px land at 50px, not 0. That hypothesis is disproved. The
 * true trigger was never reproduced, because the only browser available here
 * keeps its tab in `visibilityState: "hidden"`, where rAF never fires at all.
 *
 * So this rewrite is deliberately built to be correct WITHOUT depending on
 * which of the candidate causes it actually was. It removes the whole class:
 *
 *   - Position is a plain JS float this component owns. It cannot be rounded,
 *     clamped, or reset by the scroll model, and it does not care whether the
 *     container is scrollable (a non-scrollable container silently swallows
 *     both `scrollLeft` writes AND `scrollBy` — which fits "arrows don't work
 *     either" better than any rounding story does).
 *   - Arrows, drag and the auto-glide all mutate that one float, so they can
 *     never disagree about where the rail is.
 *   - `dt` is clamped, so a restored window resumes instead of teleporting.
 *   - Motion is applied as a compositor transform: no layout, no reflow.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Looping: the item list is repeated enough times to cover the viewport plus
 * one spare copy, and the offset is taken modulo ONE copy's width. The seam is
 * therefore always off-screen and the wrap is invisible.
 */
import * as React from "react";
import { useI18n } from "@/lib/i18n";
import type { ProductCard as ProductCardData } from "@/lib/catalog";
import { ProductCard } from "@/components/product/ProductCard";

/** Constant glide speed. Slow enough to read a title, fast enough to feel alive. */
const SPEED_PX_S = 34;
/** Pointer travel beyond which a gesture is a drag, not a click. */
const DRAG_SLOP_PX = 6;
/** Arrow nudge distance, in cards. */
const NUDGE_CARDS = 2;
const TWEEN_MS = 420;

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export function MarqueeRail({ items }: { items: ProductCardData[] }) {
  const { dir } = useI18n();
  const viewportRef = React.useRef<HTMLDivElement>(null);
  const trackRef = React.useRef<HTMLDivElement>(null);
  const copyRef = React.useRef<HTMLDivElement>(null);

  /** How many times the list is repeated. Measured, not guessed. */
  const [copies, setCopies] = React.useState(2);

  // Everything the animation touches lives in refs: this component renders
  // once and then never re-renders for motion. A 60fps setState would re-run
  // every ProductCard in the rail sixty times a second.
  const offset = React.useRef(0);
  const period = React.useRef(0); // width of ONE copy
  const paused = React.useRef(false);
  const dragging = React.useRef(false);
  const captured = React.useRef(false);
  const dragStart = React.useRef({ x: 0, offset: 0, moved: 0 });
  const suppressClick = React.useRef(false);
  const tween = React.useRef<{ from: number; to: number; start: number } | null>(
    null,
  );
  /** Off-screen rails must not animate — see the scheduler note below. */
  const onScreen = React.useRef(true);
  /** Imperative handle installed by the animation effect. */
  const kick = React.useRef<() => void>(() => {});

  const enoughToLoop = items.length >= 3;

  // ── Measure: one copy's width, and how many copies cover the viewport ──────
  React.useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const copy = copyRef.current;
    if (!viewport || !copy) return;

    const measure = () => {
      const copyWidth = copy.getBoundingClientRect().width;
      const viewWidth = viewport.getBoundingClientRect().width;
      if (copyWidth <= 0) return;
      period.current = copyWidth;
      // +1 spare copy so the tail never exposes empty space mid-wrap.
      const needed = Math.max(2, Math.ceil(viewWidth / copyWidth) + 1);
      setCopies((c) => (c === needed ? c : needed));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(viewport);
    ro.observe(copy);
    return () => ro.disconnect();
  }, [items]);

  // ── The glide loop ────────────────────────────────────────────────────────
  //
  // The loop is SELF-SUSPENDING. It exits whenever there is nothing to move —
  // cursor parked on the rail, rail scrolled out of view, reduced-motion, or a
  // list too short to loop — and is restarted by `kick()` from whichever
  // interaction made motion necessary again.
  //
  // An unconditional `requestAnimationFrame` chain is the easy version, and it
  // is wrong: it pins a compositor thread awake for the entire session on a
  // page a shopper may leave open for an hour, and it keeps the document from
  // ever reaching an idle frame.
  React.useEffect(() => {
    const track = trackRef.current;
    const viewport = viewportRef.current;
    if (!track || !viewport) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let running = false;
    let last = 0;

    // RTL reads right-to-left, so the strip travels the other way.
    const sign = dir === "rtl" ? -1 : 1;

    const shouldGlide = () =>
      !paused.current &&
      !dragging.current &&
      onScreen.current &&
      enoughToLoop &&
      !reduced.matches;

    const paint = () => {
      const p = period.current;
      if (p > 0) offset.current = ((offset.current % p) + p) % p;
      // Snap to whole DEVICE pixels: a fractional translate makes the browser
      // re-rasterise every card's text each frame, which is what stutters on
      // phones. 34px/s still moves smoothly at 1-3x DPR.
      const dpr = window.devicePixelRatio || 1;
      track.style.transform = `translate3d(${-Math.round(offset.current * dpr) / dpr}px,0,0)`;
    };

    const frame = (now: number) => {
      // Clamp dt. A backgrounded tab, a devtools breakpoint, or a minimised
      // window all produce a multi-second gap; without this the rail teleports
      // on the first frame back.
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      const t = tween.current;
      if (t) {
        const p = Math.min((now - t.start) / TWEEN_MS, 1);
        offset.current = t.from + (t.to - t.from) * easeOutCubic(p);
        if (p >= 1) tween.current = null;
      } else if (shouldGlide()) {
        offset.current += sign * SPEED_PX_S * dt;
      }

      paint();

      // Keep going only while something still needs to move.
      if (tween.current || dragging.current || shouldGlide()) {
        raf = requestAnimationFrame(frame);
      } else {
        running = false;
      }
    };

    const start = () => {
      if (running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    kick.current = start;

    // Pause when the rail leaves the viewport. A shopper reading the country
    // grid at the bottom of the page gains nothing from a rail animating
    // several screens above them.
    const io = new IntersectionObserver(
      ([entry]) => {
        onScreen.current = entry.isIntersecting;
        if (entry.isIntersecting) start();
      },
      { rootMargin: "120px" },
    );
    io.observe(viewport);

    const onMotionPrefChange = () => start();
    reduced.addEventListener("change", onMotionPrefChange);

    paint();
    start();

    return () => {
      io.disconnect();
      reduced.removeEventListener("change", onMotionPrefChange);
      cancelAnimationFrame(raf);
      running = false;
      kick.current = () => {};
    };
  }, [dir, enoughToLoop]);

  // ── Arrows ────────────────────────────────────────────────────────────────
  const nudge = (cards: number) => {
    const card = trackRef.current?.querySelector<HTMLElement>("[data-card]");
    const step = (card?.offsetWidth ?? 200) + 16;
    tween.current = {
      from: offset.current,
      to: offset.current + cards * step,
      start: performance.now(),
    };
    kick.current(); // arrows work while the cursor is parked (i.e. while paused)
  };

  // ── Drag ──────────────────────────────────────────────────────────────────
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return; // leave right/middle click alone
    dragging.current = true;
    captured.current = false;
    tween.current = null; // a grab cancels an in-flight arrow nudge
    dragStart.current = { x: e.clientX, offset: offset.current, moved: 0 };
    // NOTE: pointer capture is deliberately NOT taken here — see onPointerMove.
    kick.current(); // drag must repaint even though hover has paused the glide
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    const dx = e.clientX - dragStart.current.x;
    dragStart.current.moved = Math.max(dragStart.current.moved, Math.abs(dx));

    /*
     * Capture only once the gesture is genuinely a drag.
     *
     * While a pointer is captured the browser dispatches the resulting `click`
     * to the CAPTURING element, so capturing on pointerdown meant the <Link>
     * inside each card never received the click and tapping a product did
     * nothing. Deferring capture past the slop threshold keeps plain clicks
     * intact while a real swipe still gets capture early enough to track
     * outside the rail.
     */
    if (!captured.current && dragStart.current.moved > DRAG_SLOP_PX) {
      captured.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }

    if (captured.current) offset.current = dragStart.current.offset - dx;
  };

  const endDrag = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    dragging.current = false;
    if (captured.current) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      captured.current = false;
    }
    // A gesture that travelled is a swipe, and a swipe must NOT also open the
    // product it happened to start on. The flag is consumed by the capture
    // handler below, which runs before the <Link>'s own click handler.
    if (dragStart.current.moved > DRAG_SLOP_PX) {
      suppressClick.current = true;
      window.setTimeout(() => (suppressClick.current = false), 0);
    }
  };

  const onClickCapture = (e: React.MouseEvent) => {
    if (suppressClick.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  if (items.length === 0) return null;

  const copyList = Array.from({ length: copies });

  return (
    <div className="group/rail relative">
      <RailArrow side="start" onClick={() => nudge(-NUDGE_CARDS)} />
      <RailArrow side="end" onClick={() => nudge(NUDGE_CARDS)} />

      <div
        ref={viewportRef}
        className="cs-rail-mask overflow-hidden"
        onMouseEnter={() => (paused.current = true)}
        onMouseLeave={() => {
          paused.current = false;
          dragging.current = false;
          kick.current(); // resume the glide from wherever the user left it
        }}
      >
        <div
          ref={trackRef}
          dir="ltr" /* motion math is direction-agnostic; the track is not */
          className="cs-rail-track cursor-grab py-1 active:cursor-grabbing"
          style={{ touchAction: "pan-y" }} /* vertical page scroll still works */
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onClickCapture={onClickCapture}
          onDragStart={(e) => e.preventDefault()}
        >
          {copyList.map((_, copyIndex) => (
            <div
              key={copyIndex}
              ref={copyIndex === 0 ? copyRef : undefined}
              className="flex shrink-0"
              /* Only the first copy is real content for assistive tech; the
                 rest are visual duplicates of the same products. */
              aria-hidden={copyIndex > 0}
            >
              {items.map((p) => (
                <div
                  key={`${copyIndex}-${p.id}`}
                  data-card
                  className="w-[168px] shrink-0 pe-4 sm:w-[204px]"
                >
                  <ProductCard product={p} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Overlay arrow. Floats OVER the rail at a fixed position (spec: "it's small
 * but it overrides the slideshow, not inside it, so it shows at the same
 * position all the time"), and stays keyboard-reachable even though it only
 * fades in on hover — `opacity` alone would leave an invisible-but-focusable
 * control, so focus-visible brings it back.
 */
function RailArrow({
  side,
  onClick,
}: {
  side: "start" | "end";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={side === "start" ? "Scroll back" : "Scroll forward"}
      className={[
        "absolute top-1/2 z-20 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full",
        "border border-[var(--border)] bg-[var(--surface)]/95 text-lg leading-none",
        "shadow-[var(--shadow-md)] backdrop-blur transition-all",
        "opacity-0 group-hover/rail:opacity-100 focus-visible:opacity-100",
        "hover:scale-105 hover:border-primary-300 hover:text-primary-600",
        side === "start" ? "start-1" : "end-1",
      ].join(" ")}
    >
      <span aria-hidden>{side === "start" ? "‹" : "›"}</span>
    </button>
  );
}
