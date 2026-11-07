"use client";

/**
 * Get Started banner slideshow.
 *
 * This is the storefront's `HeroSlider` mechanics, deliberately: that component
 * is already tuned for the behaviours a banner needs, and each of them exists
 * because of a specific failure, not a preference. Rewriting it from scratch
 * here would have re-earned every one of those bugs. What differs is the data
 * (dashboard banners, internal routes) and the chrome (dashboard tokens).
 *
 * The mechanics worth keeping, and why:
 *
 *  - TRACK, NOT CROSSFADE. Slides sit side by side on a translated strip, so a
 *    drag moves the artwork under the finger and the neighbour genuinely
 *    follows it in. A crossfade cannot be dragged — there is nothing to pull.
 *
 *  - A DRAG MUST NOT OPEN THE LINK. Pointer travel past DRAG_SLOP_PX marks the
 *    gesture as a swipe, and a capture-phase click handler eats the click
 *    before the <a> sees it. A clean click still navigates, which is the point
 *    of a banner.
 *
 *  - CAPTURE IS DEFERRED. Taking pointer capture on pointerdown routes the
 *    resulting click to the capturing element, so the anchor never sees it and
 *    the banner stops navigating entirely. Capture is therefore taken only once
 *    the gesture is already a drag.
 *
 *  - INFINITE LOOP WITH A FOLD GUARD. The track carries clones of the last and
 *    first slides. `transitionend` drives the cosmetic snap, but correctness
 *    must not depend on it — a backgrounded tab and `prefers-reduced-motion`
 *    both skip the transition, and autoplay keeps counting. Every position
 *    change folds back onto a real slide, so `pos` can never walk off the track
 *    and render empty space.
 *
 *  - RTL: the track is a PHYSICAL strip (`dir="ltr"`), so a drag moves the
 *    pixels under the user's finger in either language. Arrows use start/end
 *    and mirror on their own.
 */
import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import type { DashboardBanner } from "@/lib/dashboard/get-started";

const AUTO_MS = 6000;
/** Pointer travel beyond which the gesture is a swipe, not a click. */
const DRAG_SLOP_PX = 6;
/** Fraction of the width that must be dragged to commit a slide change. */
const COMMIT_RATIO = 0.18;

export function BannerSlider({ banners }: { banners: DashboardBanner[] }) {
  const count = banners.length;
  const loop = count > 1;

  const viewportRef = React.useRef<HTMLDivElement>(null);
  const trackRef = React.useRef<HTMLDivElement>(null);

  const [pos, setPos] = React.useState(loop ? 1 : 0);
  const [noAnim, setNoAnim] = React.useState(false);
  const [paused, setPaused] = React.useState(false);

  const dragging = React.useRef(false);
  const captured = React.useRef(false);
  const dragStart = React.useRef({ x: 0, moved: 0 });
  const suppressClick = React.useRef(false);

  const slides = loop ? [banners[count - 1], ...banners, banners[0]] : banners;
  const realIndex = loop ? (pos - 1 + count) % count : 0;

  const fold = React.useCallback(
    (p: number) => {
      if (p >= 1 && p <= count) return p;
      if (p === 0) return count;
      if (p === count + 1) return 1;
      return ((((p - 1) % count) + count) % count) + 1;
    },
    [count],
  );

  React.useEffect(() => {
    if (paused || !loop) return;
    const id = setInterval(() => setPos((p) => fold(p) + 1), AUTO_MS);
    return () => clearInterval(id);
  }, [paused, loop, fold]);

  React.useEffect(() => {
    if (!noAnim) return;
    const id = setTimeout(() => setNoAnim(false), 0);
    return () => clearTimeout(id);
  }, [noAnim]);

  const onTransitionEnd = () => {
    if (!loop) return;
    if (pos === 0 || pos === count + 1) {
      setNoAnim(true);
      setPos(fold(pos));
    }
  };

  const go = (delta: number) => {
    if (!loop) return;
    setPos((p) => fold(p) + delta);
  };

  const applyOffset = (dx: number) => {
    const track = trackRef.current;
    if (!track) return;
    track.style.transition = "none";
    track.style.transform = `translate3d(calc(${-pos * 100}% + ${dx}px), 0, 0)`;
  };

  const forceSettle = () => {
    const track = trackRef.current;
    if (track) track.style.transform = `translate3d(${-pos * 100}%, 0, 0)`;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!loop || e.button !== 0) return;
    dragging.current = true;
    captured.current = false;
    dragStart.current = { x: e.clientX, moved: 0 };
    setPaused(true);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    const dx = e.clientX - dragStart.current.x;
    dragStart.current.moved = Math.max(dragStart.current.moved, Math.abs(dx));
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

    if (trackRef.current) trackRef.current.style.transition = "";

    if (moved > DRAG_SLOP_PX) {
      suppressClick.current = true;
      window.setTimeout(() => (suppressClick.current = false), 0);
      if (Math.abs(dx) > width * COMMIT_RATIO) go(dx < 0 ? 1 : -1);
      else forceSettle();
    } else {
      forceSettle();
    }
    setPaused(false);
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
      className="relative overflow-hidden rounded-[var(--radius-xl,18px)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] shadow-[var(--shadow-md)]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => {
        setPaused(false);
        dragging.current = false;
      }}
      aria-roledescription="carousel"
      aria-label="Featured services"
    >
      {/*
        Height: fixed crops on small screens, TRUE ASPECT on desktop.

        The artwork is 1600×420. A fixed desktop height shorter than
        `width ÷ 3.81` makes `object-cover` eat the top and bottom of every
        slide — which is exactly why this read as cropped: at ~1200px wide the
        artwork wants 316px and it was being given 252px, so a fifth of it was
        thrown away.

        `lg:aspect-[1600/420]` lets the height follow the width, so the desktop
        banner shows the whole slide at any container width, with zero crop and
        no magic number to re-tune when `--gs-w` changes. The runaway-height
        worry that argued for a fixed cap doesn't apply: the page container caps
        the width at 1360px, which puts the tallest possible banner at ~357px.

        Below `lg` the aspect is too letterbox-thin to read, so those two
        breakpoints keep explicit heights and crop deliberately — the artwork is
        centred precisely so a centre crop never cuts the headline.
      */}
      <div
        ref={viewportRef}
        className="relative h-[168px] overflow-hidden sm:h-[230px] lg:h-auto lg:aspect-[1600/420]"
      >
        <div
          ref={trackRef}
          dir="ltr" /* physical strip — see the RTL note in the file header */
          className={cn(
            "flex h-full",
            loop && "cursor-grab active:cursor-grabbing",
            !noAnim && "transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]",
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
            const isFirstReal = loop ? i === 1 : i === 0;
            const isClone = loop && (i === 0 || i === slides.length - 1);
            return (
              <div key={`${b.id}-${i}`} className="h-full w-full shrink-0" aria-hidden={isClone || undefined}>
                {/* The whole artwork navigates — that IS the CTA. */}
                <Link href={b.href} className="block h-full w-full" draggable={false}>
                  {/* Plain <img>: these are same-origin SVGs, which next/image
                      refuses to optimise without `dangerouslyAllowSVG`. Turning
                      that on globally to serve three placeholder banners would
                      let any future SVG upload execute script through the image
                      pipeline — not a trade worth making for a 2 KB vector. */}
                  <picture>
                    {b.imageMobile && <source media="(max-width: 639px)" srcSet={b.imageMobile} />}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={b.image}
                      alt={isClone ? "" : b.alt}
                      className="h-full w-full select-none object-cover"
                      draggable={false}
                      loading={isFirstReal ? "eager" : "lazy"}
                      fetchPriority={isFirstReal ? "high" : "low"}
                    />
                  </picture>
                </Link>
              </div>
            );
          })}
        </div>
      </div>

      {loop && (
        <>
          <button
            type="button"
            onClick={() => go(-1)}
            className="absolute start-2 top-1/2 z-10 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-black/25 text-white backdrop-blur-sm transition-colors hover:bg-black/45"
            aria-label="Previous slide"
          >
            <span aria-hidden className="rtl:rotate-180">
              ‹
            </span>
          </button>
          <button
            type="button"
            onClick={() => go(1)}
            className="absolute end-2 top-1/2 z-10 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-black/25 text-white backdrop-blur-sm transition-colors hover:bg-black/45"
            aria-label="Next slide"
          >
            <span aria-hidden className="rtl:rotate-180">
              ›
            </span>
          </button>

          <div className="absolute bottom-3 start-1/2 z-10 flex -translate-x-1/2 gap-1.5 rtl:translate-x-1/2">
            {banners.map((b, i) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setPos(i + 1)}
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  i === realIndex ? "w-6 bg-white" : "w-1.5 bg-white/50 hover:bg-white/80",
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
