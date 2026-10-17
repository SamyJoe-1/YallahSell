"use client";

/**
 * Hero — the banner slideshow.
 *
 * Conversion mechanics per spec: the ENTIRE image is the click target and
 * navigates to the slide's link; the prev/next arrows are deliberately small,
 * low-contrast and tucked to the edges, so the natural action is hitting the
 * artwork rather than fiddling with navigation. Auto-advances every 6s and
 * pauses on hover (reading intent).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * DRAG TO SWAP — and why this is a track, not a crossfade
 *
 * The slides used to be stacked absolutely and cross-faded, which cannot be
 * dragged: there is no neighbour on screen to pull in, so a swipe could only
 * ever be a gesture that triggered a fade somewhere else. To make the banner
 * grab-and-swap like the Top Selling rail, the slides now sit side by side on
 * a translated track, so a drag moves the artwork under the finger and the
 * next slide genuinely follows it in.
 *
 * A drag must NOT also open the banner's link. Same discrimination the rail
 * uses: pointer travel past DRAG_SLOP_PX marks the gesture as a swipe, and a
 * capture-phase click handler eats the click before the <a> ever sees it. A
 * clean click (no travel) still navigates, which is the whole point of the
 * banner.
 *
 * INFINITE LOOP: the track carries a clone of the last slide before the first
 * and a clone of the first after the last. Advancing past either end lands on
 * a clone and then silently snaps to its real twin with the transition
 * disabled — so wrapping never rewinds across every slide, and never cuts.
 *
 * RTL: the track is a PHYSICAL strip (`dir="ltr"`), so a drag moves the pixels
 * the user is actually touching in either language. The arrows use
 * start/end and therefore mirror on their own — in RTL the "back" arrow lands
 * on the right, which is correct for right-to-left reading.
 * ─────────────────────────────────────────────────────────────────────────────
 */
import * as React from "react";
import type { Banner } from "@/lib/catalog";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/cn";
import { SmartImg } from "@/components/ui/SmartImg";
import { snapTrack, isTrackTransition } from "@/lib/carousel";

/** A full URL is used as typed (a missing colon — `https//x` — is repaired);
 *  only a root-relative path flagged external is resolved against the main site. */
function resolveBannerHref(href: string, isExternal: boolean): string {
  const h = href.trim().replace(/^(https?)\/\//i, "$1://");
  if (/^https?:\/\//i.test(h)) return h;
  return isExternal ? `${SITE.mainUrl}${h.startsWith("/") ? h : `/${h}`}` : h;
}

const AUTO_MS = 6000;
/** Pointer travel beyond which the gesture is a swipe, not a click. */
const DRAG_SLOP_PX = 6;
/** Fraction of the banner width that must be dragged to commit a slide change. */
const COMMIT_RATIO = 0.18;

export function HeroSlider({ banners }: { banners: Banner[] }) {
  const count = banners.length;
  const loop = count > 1;

  const viewportRef = React.useRef<HTMLDivElement>(null);
  const trackRef = React.useRef<HTMLDivElement>(null);

  // `pos` indexes the RENDERED track (clones included), so real slide i sits at
  // pos i+1 when looping. Kept in state because the settled position is what
  // React paints; the in-flight drag offset is written imperatively.
  const [pos, setPos] = React.useState(loop ? 1 : 0);
  const [paused, setPaused] = React.useState(false);

  const dragging = React.useRef(false);
  const captured = React.useRef(false);
  const dragStart = React.useRef({ x: 0, moved: 0 });
  const suppressClick = React.useRef(false);

  const slides = loop
    ? [banners[count - 1], ...banners, banners[0]]
    : banners;

  /** Real slide currently shown — drives the dots and a11y labels. */
  const realIndex = loop ? (pos - 1 + count) % count : 0;

  /**
   * Fold any track position back onto a REAL slide.
   *
   * The clone snap below is cosmetic — it exists so wrapping doesn't visibly
   * rewind. Correctness must NOT depend on it, because `transitionend` is not
   * guaranteed to fire: a backgrounded tab never runs the transition, and
   * neither does `prefers-reduced-motion`, and a drag can cancel one midway.
   * When the event is missed, autoplay keeps incrementing and `pos` walks off
   * the end of the track — the banner then renders empty space, which is
   * exactly what happened before this guard existed.
   *
   * So every position change folds first. `pos` can never leave the track.
   */
  const fold = React.useCallback(
    (p: number) => {
      if (p >= 1 && p <= count) return p; // already a real slide
      if (p === 0) return count; // leading clone  → last real
      if (p === count + 1) return 1; // trailing clone → first real
      // Drifted further than one clone: a transition was missed entirely.
      return (((p - 1) % count) + count) % count + 1;
    },
    [count],
  );

  // ── Auto-advance ──────────────────────────────────────────────────────────
  React.useEffect(() => {
    if (paused || !loop) return;
    // Folds too — setInterval keeps running in a backgrounded tab where the
    // transition (and therefore the clone snap) never happens.
    const id = setInterval(() => setPos((p) => fold(p) + 1), AUTO_MS);
    return () => clearInterval(id);
  }, [paused, loop, fold]);

  /**
   * ── Clone snap ───────────────────────────────────────────────────────────
   * Landing on a clone means the track is showing a pixel-identical copy of a
   * real slide, so it can be moved onto the real one without anybody seeing
   * it. `snapTrack` does that correction synchronously, right here — see
   * `lib/carousel` for why it is imperative and not React state.
   */
  const onTransitionEnd = (e: React.TransitionEvent<HTMLDivElement>) => {
    if (!loop || !isTrackTransition(e)) return;
    if (pos !== 0 && pos !== count + 1) return;
    const real = fold(pos);
    snapTrack(trackRef.current, -real * 100);
    setPos(real);
  };

  /**
   * Advance by `delta`, folding off a clone FIRST so the next step is always
   * measured from a real slide.
   */
  const go = (delta: number) => {
    if (!loop) return;
    setPos((p) => fold(p) + delta);
  };

  // ── Drag ──────────────────────────────────────────────────────────────────
  const applyOffset = (dx: number) => {
    const track = trackRef.current;
    if (!track) return;
    track.style.transition = "none";
    track.style.transform = `translate3d(calc(${-pos * 100}% + ${dx}px), 0, 0)`;
  };

  const releaseTrack = () => {
    const track = trackRef.current;
    if (track) track.style.transition = "";
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!loop || e.button !== 0) return;
    dragging.current = true;
    captured.current = false;
    dragStart.current = { x: e.clientX, moved: 0 };
    setPaused(true); // a hand on the banner is reading intent, same as hover
    // NOTE: pointer capture is deliberately NOT taken here — see onPointerMove.
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    const dx = e.clientX - dragStart.current.x;
    dragStart.current.moved = Math.max(dragStart.current.moved, Math.abs(dx));

    /*
     * Capture only once the gesture is genuinely a drag.
     *
     * Capturing on pointerdown breaks the banner's whole purpose: while a
     * pointer is captured the browser dispatches the resulting `click` to the
     * CAPTURING element, so the <a> underneath never sees it and a normal
     * click stopped navigating entirely. Deferring capture past the slop
     * threshold means a click is never captured, while a real drag still gets
     * capture early enough to keep tracking outside the element.
     */
    if (!captured.current && dragStart.current.moved > DRAG_SLOP_PX) {
      captured.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }

    if (captured.current) applyOffset(dx);
  };

  const endDrag = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    dragging.current = false;
    if (captured.current) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      captured.current = false;
    }

    const dx = e.clientX - dragStart.current.x;
    const width = viewportRef.current?.clientWidth ?? 1;
    const moved = dragStart.current.moved;

    releaseTrack();

    if (moved > DRAG_SLOP_PX) {
      // A swipe must never also open the banner it started on.
      suppressClick.current = true;
      window.setTimeout(() => (suppressClick.current = false), 0);
      // Dragging left pulls the NEXT slide in; dragging right pulls the previous.
      if (Math.abs(dx) > width * COMMIT_RATIO) go(dx < 0 ? 1 : -1);
      else forceSettle();
    } else {
      forceSettle();
    }
    setPaused(false);
  };

  /**
   * Snap back to the current slide when a drag did not travel far enough to
   * commit. `pos` has not changed, so React will not re-render and will not
   * clear the inline transform the drag wrote — it has to be cleared here.
   */
  const forceSettle = () => {
    const track = trackRef.current;
    if (track) track.style.transform = `translate3d(${-pos * 100}%, 0, 0)`;
  };

  const onClickCapture = (e: React.MouseEvent) => {
    if (suppressClick.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  if (count === 0) return null;

  return (
    <section
      className="relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface-muted)] shadow-[var(--shadow-md)]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => {
        setPaused(false);
        dragging.current = false;
      }}
      aria-roledescription="carousel"
    >
      {/*
        Fixed heights, not an aspect ratio.

        An aspect ratio ties the hero's height to the viewport's WIDTH, so on a
        wide desktop the banner grew until it owned the whole first screen and
        pushed Top Selling — the section the marketing plan wants seen
        immediately after the campaign — entirely below the fold. Capping the
        height decouples the two: the banner stays a band at every width, and
        the rail always starts within the first screen.

        The artwork is generated at 1600×420 and centred precisely so these
        crops never cut the headline (see scripts/gen-banners.mjs).
      */}
      <div
        ref={viewportRef}
        className="relative h-[172px] overflow-hidden sm:h-[220px] lg:h-[288px]"
      >
        <div
          ref={trackRef}
          dir="ltr" /* physical strip — see the RTL note in the file header */
          className={cn(
            "flex h-full",
            loop && "cursor-grab active:cursor-grabbing",
            "transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]",
          )}
          style={{ transform: `translate3d(${-pos * 100}%, 0, 0)`, touchAction: "pan-y" }}
          onTransitionEnd={onTransitionEnd}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onClickCapture={onClickCapture}
          onDragStart={(e) => e.preventDefault()}
        >
          {slides.map((b, i) => {
            const img = b.image ?? b.imageMobile;
            // Only the first REAL slide is the LCP candidate; clones and later
            // slides must not compete with it for bandwidth.
            const isFirstReal = loop ? i === 1 : i === 0;
            const isClone = loop && (i === 0 || i === slides.length - 1);

            const slide = (
              <picture>
                {b.imageMobile && (
                  <source media="(max-width: 640px)" srcSet={b.imageMobile} />
                )}
                {img ? (
                  <SmartImg
                    src={img}
                    alt={isClone ? "" : (b.alt ?? "")}
                    className="h-full w-full select-none object-cover"
                    priority={isFirstReal}
                  />
                ) : (
                  <div className="h-full w-full bg-[image:var(--brand-grad)]" />
                )}
              </picture>
            );

            return (
              <div
                key={`${b.id}-${i}`}
                className="h-full w-full shrink-0"
                aria-hidden={isClone || undefined}
              >
                {/* The whole artwork navigates — that IS the CTA.
                    `isExternal` means the slide points into PROJECT 1, which is
                    a different deployment on a different origin. Its href is
                    stored as a root-relative path, so it has to be resolved
                    against the main site — rendered bare it would resolve
                    against this subdomain and 404 (banner 1,
                    /services/dropshipping, did exactly that). */}
                {b.href ? (
                  <a
                    href={resolveBannerHref(b.href, b.isExternal)}
                    className="block h-full w-full"
                    draggable={false}
                  >
                    {slide}
                  </a>
                ) : (
                  slide
                )}
              </div>
            );
          })}
        </div>
      </div>

      {loop && (
        <>
          {/* Small, edge-tucked arrows — intentionally secondary.
              start = back, end = forward; both mirror in RTL on their own. */}
          <button
            type="button"
            onClick={() => go(-1)}
            className="absolute start-2 top-1/2 z-10 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-black/25 text-sm text-white backdrop-blur-sm transition-colors hover:bg-black/45"
            aria-label="Previous slide"
          >
            <span aria-hidden className="rtl:rotate-180">
              ‹
            </span>
          </button>
          <button
            type="button"
            onClick={() => go(1)}
            className="absolute end-2 top-1/2 z-10 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-black/25 text-sm text-white backdrop-blur-sm transition-colors hover:bg-black/45"
            aria-label="Next slide"
          >
            <span aria-hidden className="rtl:rotate-180">
              ›
            </span>
          </button>

          {/* Position dots */}
          <div className="absolute bottom-3 start-1/2 z-10 flex -translate-x-1/2 gap-1.5 rtl:translate-x-1/2">
            {banners.map((b, i) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setPos(i + 1)}
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  i === realIndex ? "w-5 bg-white" : "w-1.5 bg-white/50 hover:bg-white/80",
                )}
                aria-label={`Slide ${i + 1}`}
                aria-current={i === realIndex}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
