"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { SmartMedia } from "@/components/ui/SmartMedia";
import { isVideoUrl } from "@/lib/media";
import { ImageLightbox } from "./ImageLightbox";
import { Assurance } from "./Assurance";
import { snapTrack, isTrackTransition } from "@/lib/carousel";

/**
 * Product gallery — a drag-to-swap stage over a thumbnail rail.
 *
 * SWIPE + INFINITE LOOP, LIKE THE HERO. The frames sit side by side on a
 * translated track and wrap seamlessly: the track carries a clone of the last
 * frame before the first and a clone of the first after the last, so swiping
 * past either end lands on a clone and then silently snaps to its real twin
 * with the transition disabled. From frame 4 of 4 a swipe right returns to 1
 * without rewinding across every frame. A clean tap is preserved; only pointer
 * travel past the slop counts as a swipe.
 *
 * SQUARE, EDGE TO EDGE. The stage is a true 1:1 that the square artwork fills
 * completely — no padding, no letterbox. An earlier `max-h` cap squashed the
 * square frame into a landscape band, which made `object-contain` center the
 * image and leave gaps down both sides; the frame is square again so the image
 * reaches all four corners and the container's rounding clips them. The
 * position dots OVERLAY the stage (bottom-centre) so they cost no layout height.
 *
 * Keyboard: the rail is a real radiogroup — arrow keys move between frames.
 */

const AUTOPLAY_MS = 5000;
const RESUME_MS = 8000;
const DRAG_SLOP_PX = 6;
const COMMIT_RATIO = 0.18;

export function ProductGallery({
  images,
  title,
  className,
}: {
  images: string[];
  title: string;
  className?: string;
}) {
  const count = images.length;
  const loop = count > 1;

  const galRef = React.useRef<HTMLDivElement>(null);
  const railBreakRef = React.useRef<HTMLSpanElement>(null);
  const railRef = React.useRef<HTMLDivElement>(null);
  const viewportRef = React.useRef<HTMLDivElement>(null);
  const trackRef = React.useRef<HTMLDivElement>(null);

  // Two facts the guarantee widget needs, both measured HERE, once per layout
  // change (a ResizeObserver callback is cheap and browser-throttled — no
  // polling, no per-frame work):
  //
  //  1. `railInside` — does the thumbnail rail overlay the image (narrow) or
  //     sit beside it (wide)? Read from a hidden sentinel that carries the
  //     rail's exact `@max-[430px]/gal` container query, so the widget follows
  //     the SAME switch, never a device media query.
  //
  //  2. `canExpand` — is there room OUTSIDE the image (the side the widget
  //     opens toward) for its full expanded width without cropping? If not, the
  //     widget drops the grip and the unfolding labels and becomes a plain
  //     icon strip whose tiles open their tooltip on a single tap.
  const EXPAND_ROOM_PX = 200;
  const [railInside, setRailInside] = React.useState(false);
  const [canExpand, setCanExpand] = React.useState(true);
  React.useEffect(() => {
    const gal = galRef.current;
    const probe = railBreakRef.current;
    if (!gal || !probe || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      setRailInside(getComputedStyle(probe).display !== "none");
      const stage = viewportRef.current?.parentElement;
      if (stage) {
        const r = stage.getBoundingClientRect();
        const rtl = getComputedStyle(gal).direction === "rtl";
        const room = rtl ? window.innerWidth - r.right : r.left;
        setCanExpand(room >= EXPAND_ROOM_PX);
      }
    };
    const ro = new ResizeObserver(measure);
    ro.observe(gal);
    measure();
    return () => ro.disconnect();
  }, []);

  // `pos` indexes the RENDERED track (clones included): real frame i sits at
  // pos i+1 when looping.
  const [pos, setPos] = React.useState(loop ? 1 : 0);
  const [pausedUntil, setPausedUntil] = React.useState(0);
  const [hovering, setHovering] = React.useState(false);
  const [lightboxOpen, setLightboxOpen] = React.useState(false);
  // A playing gallery video holds the carousel; a paused one does not.
  const [videoPlaying, setVideoPlaying] = React.useState(false);

  const slides = loop ? [images[count - 1], ...images, images[0]] : images;
  const active = loop ? (pos - 1 + count) % count : 0;

  const nudge = React.useCallback(() => {
    setPausedUntil(Date.now() + RESUME_MS);
  }, []);

  /** Fold any track position back onto a REAL frame (correctness never depends
      on the cosmetic clone snap, which can be missed in a backgrounded tab). */
  const fold = React.useCallback(
    (p: number) => {
      if (p >= 1 && p <= count) return p;
      if (p === 0) return count;
      if (p === count + 1) return 1;
      return ((((p - 1) % count) + count) % count) + 1;
    },
    [count],
  );

  // ── Autoplay ────────────────────────────────────────────────────────────────
  React.useEffect(() => {
    if (!loop || hovering || videoPlaying) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      if (Date.now() < pausedUntil) return;
      setPos((p) => fold(p) + 1);
    }, AUTOPLAY_MS);
    return () => window.clearInterval(id);
  }, [loop, hovering, videoPlaying, pausedUntil, fold]);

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

  const go = (delta: number) => {
    if (!loop) return;
    nudge();
    setPos((p) => fold(p) + delta);
  };

  const select = (real: number) => {
    nudge();
    setPos(loop ? real + 1 : real);
  };

  // ── Drag ────────────────────────────────────────────────────────────────────
  const dragging = React.useRef(false);
  const captured = React.useRef(false);
  const dragStart = React.useRef({ x: 0, moved: 0 });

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
    nudge();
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
    const track = trackRef.current;
    if (track) track.style.transition = "";
    if (
      dragStart.current.moved > DRAG_SLOP_PX &&
      Math.abs(dx) > width * COMMIT_RATIO
    ) {
      go(dx < 0 ? 1 : -1);
    } else {
      forceSettle();
    }
  };

  /** A genuine tap on the stage opens the zoom viewer. `dragStart.current.moved`
      already tracks how far this gesture travelled (0 for a plain tap, and for
      the single-image case where the pointer handlers never run at all), so a
      swipe that just repositioned the track never also opens the lightbox. */
  const onStageClick = () => {
    if (dragStart.current.moved > DRAG_SLOP_PX) return;
    // A tap on a video is the player's (play/pause/scrub), not "open zoom".
    if (isVideoUrl(images[active])) return;
    setLightboxOpen(true);
  };

  /** The rail is vertical on a wide column and horizontal on a narrow one, so
      BOTH axes have to move the selection — a user facing a vertical list of
      thumbnails reaches for Down, not Right. Left/Right stay direction-aware
      (they mirror in Arabic); Up/Down are absolute, because a vertical list
      does not flip. */
  const onRailKey = (e: React.KeyboardEvent) => {
    const keys = ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    const dir = document.documentElement.dir === "rtl" ? -1 : 1;
    const delta =
      e.key === "ArrowRight"
        ? dir
        : e.key === "ArrowLeft"
          ? -dir
          : e.key === "ArrowDown"
            ? 1
            : -1;
    const next = (active + delta + count) % count;
    select(next);
    const el = railRef.current?.children[next] as HTMLElement | undefined;
    el?.focus();
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  if (count === 0) {
    return (
      <div
        className={cn(
          "aspect-square w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)]",
          className,
        )}
        aria-hidden="true"
      />
    );
  }

  return (
    <div
      ref={galRef}
      className={cn("@container/gal", className)}
      onPointerEnter={() => setHovering(true)}
      onPointerLeave={() => setHovering(false)}
    >
      {/* Sentinel: mirrors the rail's own `@max-[430px]/gal` switch so JS can
          read which side of it we are on without measuring widths. */}
      <span
        ref={railBreakRef}
        aria-hidden="true"
        className="hidden @max-[430px]/gal:block"
      />
      <div className="relative flex items-start gap-2.5 @max-[430px]/gal:flex-col">
        {/* ── Thumbnail rail — VERTICAL beside the stage on a wide column, a
               VERTICAL OVERLAY inside the stage on a narrow one.

               Beside the stage it costs width, not height — which this column
               has, and which the square stage was going to convert into height
               anyway. Inactive frames sit at 55% opacity so the rail reads as a
               set of alternates rather than as five images competing with the
               one on show; hover and the active frame bring it back to full.

               On a NARROW column a strip UNDER the stage is exactly the shape a
               competitor uses, and it also spent ~70px of HEIGHT in a column
               whose entire job is to be one big picture. So below 430px the rail
               lifts INTO the frame and stays VERTICAL: absolutely pinned to the
               stage's left edge and vertically centred (the flex row is
               `relative` and, once the rail leaves the flow, its only in-flow
               child is the full-width stage — so the row's box IS the stage's
               box). It floats on a low-opacity plate — NO backdrop blur, so the
               selected artwork behind it stays sharp — and scrolls VERTICALLY
               with a `max-h` cap, so 10+ images stack and scroll inside the
               widget instead of blowing the layout out. The position dots are
               redundant with it there and hide.

               The 430px switch is a container query on the GALLERY, not the
               viewport: what decides whether a 64px side rail can be spared is
               how wide this column actually is. ── */}
        {loop && (
          <div
            ref={railRef}
            role="radiogroup"
            aria-label={title}
            onKeyDown={onRailKey}
            className={cn(
              "cs-scroll-thin flex min-h-0 w-16 shrink-0 flex-col gap-2 self-stretch overflow-y-auto",
              "@max-[430px]/gal:absolute @max-[430px]/gal:left-2 @max-[430px]/gal:top-1/2 @max-[430px]/gal:z-20 @max-[430px]/gal:-translate-y-1/2",
              "@max-[430px]/gal:h-auto @max-[430px]/gal:max-h-[calc(100%-1rem)] @max-[430px]/gal:w-auto @max-[430px]/gal:gap-1.5 @max-[430px]/gal:self-auto",
              "@max-[430px]/gal:overflow-x-hidden @max-[430px]/gal:overflow-y-auto @max-[430px]/gal:[scrollbar-width:none] @max-[430px]/gal:[&::-webkit-scrollbar]:hidden",
              "@max-[430px]/gal:rounded-[var(--radius-md)] @max-[430px]/gal:bg-black/35 @max-[430px]/gal:p-1.5",
            )}
          >
            {images.map((src, i) => (
              <button
                key={src}
                type="button"
                role="radio"
                aria-checked={i === active}
                tabIndex={i === active ? 0 : -1}
                onClick={() => select(i)}
                className={cn(
                  "relative h-14 w-14 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border-2 bg-[var(--surface)] transition @max-[430px]/gal:h-11 @max-[430px]/gal:w-11",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                  i === active
                    ? "border-[var(--brand)] opacity-100"
                    : "border-[var(--border)] opacity-55 hover:border-[var(--border-strong)] hover:opacity-100",
                )}
              >
                <SmartMedia src={src} alt="" mode="thumb" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}

        {/* No rail on a single-image product — but still reserve its lateral
            band so the guarantee widget lands in the SAME place it would beside
            a rail (and the hero stays the same width across products). Hidden
            below 430px, where the widget goes inside the image instead. */}
        {!loop && (
          <div
            aria-hidden="true"
            className="w-16 shrink-0 self-stretch @max-[430px]/gal:hidden"
          />
        )}

        {/* Stage column: carries the sizing and is the positioning context for
            the guarantee widget. NOT `overflow-hidden` — the widget hugs the
            image's LEFT edge and pokes into the margin beside it, and its
            hover-panel grows back over the image; the clipping the artwork
            needs stays on the `viewportRef` child. */}
        <div className="relative order-1 min-w-0 flex-1 @max-[430px]/gal:w-full">
        <div
          ref={viewportRef}
          className="relative w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)]"
        >
        <div className="aspect-square w-full">
          <div
            ref={trackRef}
            dir="ltr"
            className={cn(
              "flex h-full",
              loop ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in",
              "transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]",
            )}
            style={{
              transform: `translate3d(${-pos * 100}%, 0, 0)`,
              touchAction: "pan-y",
            }}
            onTransitionEnd={onTransitionEnd}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onDragStart={(e) => e.preventDefault()}
            onClick={onStageClick}
          >
            {slides.map((src, i) => {
              const isClone = loop && (i === 0 || i === slides.length - 1);
              return (
                <div key={`${src}-${i}`} className="h-full w-full shrink-0">
                  <SmartMedia
                    src={src}
                    mode="stage"
                    active={i === pos}
                    eager={!isClone}
                    onPlayingChange={setVideoPlaying}
                    alt={!isClone && i === pos ? title : ""}
                    className="h-full w-full select-none object-cover"
                    loading={i <= 1 ? "eager" : "lazy"}
                    fetchPriority={i === 1 || (!loop && i === 0) ? "high" : undefined}
                    draggable={false}
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Position dots — OVERLAY, so they add no height. Hidden below 430px:
            the thumbnail rail overlays the same bottom edge there and already
            shows position via its active frame. */}
        {loop && (
          <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center @max-[430px]/gal:hidden">
            <div className="flex gap-1.5 rounded-full bg-black/30 px-2 py-1 backdrop-blur-sm">
              {images.map((src, i) => (
                <span
                  key={src}
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 rounded-full transition-all duration-300",
                    i === active ? "w-4 bg-white" : "w-1.5 bg-white/50",
                  )}
                />
              ))}
            </div>
          </div>
        )}
        </div>

        {/* Guarantees — the full expandable widget beside the image when the
            rail is beside the stage AND there is room to open it; otherwise a
            plain 3-icon strip whose tiles open a tooltip on one tap (inside the
            image when the rail overlays it, in the margin when it does not).
            Follows measured layout, never a device width. */}
        <Assurance
          key={`${railInside}-${canExpand}`}
          insideImage={railInside}
          canExpand={canExpand}
        />
        </div>
      </div>

      <ImageLightbox
        open={lightboxOpen}
        images={images}
        index={active}
        title={title}
        onClose={() => setLightboxOpen(false)}
        onIndexChange={select}
      />
    </div>
  );
}
