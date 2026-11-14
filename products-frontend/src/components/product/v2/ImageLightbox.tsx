"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { isVideoUrl } from "@/lib/media";
import { GalleryVideo } from "@/components/ui/GalleryVideo";

/**
 * Fullscreen zoom viewer for the product gallery.
 *
 * ── Why the transform lives in a REF, not in state ──────────────────────────
 * The first version kept `scale`/`tx`/`ty` in three `useState`s and updated the
 * offsets from inside the `setScale` updater. That is a side effect inside a
 * reducer: React double-invokes updaters in StrictMode, so every wheel tick
 * applied the pan twice and the image shot thousands of pixels off-screen —
 * a "zoom" that instantly blanked to an empty backdrop.
 *
 * Now a single ref holds the whole view and the transform is written straight
 * to the element. One source of truth, no reducer side effects, and no React
 * re-render per pointermove — a pinch or drag stays on the compositor instead
 * of pushing 60 renders a second through the tree. React state is used only
 * for things that actually change the UI shape (current index, zoomed flag).
 *
 * ── Panning is clamped ──────────────────────────────────────────────────────
 * `clampPan` bounds the offset to the overflow the current scale actually
 * produces, so the image can never be flung outside the viewport. At scale 1
 * the bound is 0 — it simply cannot be moved off-centre.
 *
 * ── Gestures ────────────────────────────────────────────────────────────────
 *   wheel                  → zoom about the cursor
 *   two-finger pinch       → zoom about the pinch midpoint
 *   double click / tap     → toggle 1x ⇄ 2.5x about that point
 *   drag while zoomed      → pan
 *   drag/swipe at 1x       → previous / next image
 *   ← →                    → previous / next image
 *   Esc                    → close
 *
 * PORTALLED TO <body>. Rendered in place it sits inside the gallery column,
 * whose ancestors establish their own stacking contexts (sticky, transform,
 * backdrop-filter). Inside one of those, `z-index` only ranks against siblings
 * in that same context, so the page's own panels painted straight over the
 * "fullscreen" overlay. The portal moves it to the document root where it
 * finally competes against the whole page.
 */

const MAX_SCALE = 5;
const MIN_SCALE = 1;
const DOUBLE_SCALE = 2.5;
const DOUBLE_TAP_MS = 300;
const TAP_SLOP_PX = 8;
/** Fraction of viewport width a 1x drag must cross to change image. */
const SWIPE_RATIO = 0.15;

type View = { scale: number; tx: number; ty: number };

export function ImageLightbox({
  open,
  images,
  index,
  title,
  onClose,
  onIndexChange,
}: {
  open: boolean;
  images: string[];
  index: number;
  title: string;
  onClose: () => void;
  onIndexChange?: (next: number) => void;
}) {
  // Defensive: this runs on every render, including while closed, so a product
  // with no images (or a caller that has not passed them yet) must degrade to
  // "nothing to show" rather than throwing and taking the page down with it.
  const count = images?.length ?? 0;

  const stageRef = React.useRef<HTMLDivElement>(null);
  const imgRef = React.useRef<HTMLImageElement & HTMLVideoElement>(null);

  const view = React.useRef<View>({ scale: 1, tx: 0, ty: 0 });
  const [i, setI] = React.useState(index);
  const [zoomed, setZoomed] = React.useState(false);

  // Gesture bookkeeping — refs, never state: none of it should trigger a render.
  const pointers = React.useRef(new Map<number, { x: number; y: number }>());
  const pinchStart = React.useRef<{ dist: number; scale: number } | null>(null);
  const panStart = React.useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  const moved = React.useRef(0);
  const lastTap = React.useRef(0);

  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

  /** Bound the offset to the overflow this scale actually creates. */
  const clampPan = React.useCallback(() => {
    const img = imgRef.current;
    const stage = stageRef.current;
    if (!img || !stage) return;
    const v = view.current;
    const maxX = Math.max(0, (img.offsetWidth * v.scale - stage.clientWidth) / 2);
    const maxY = Math.max(0, (img.offsetHeight * v.scale - stage.clientHeight) / 2);
    v.tx = clamp(v.tx, -maxX, maxX);
    v.ty = clamp(v.ty, -maxY, maxY);
  }, []);

  const apply = React.useCallback((animate = false) => {
    const img = imgRef.current;
    if (!img) return;
    const v = view.current;
    img.style.transition = animate ? "transform 180ms cubic-bezier(0.16,1,0.3,1)" : "none";
    img.style.transform = `translate3d(${v.tx}px, ${v.ty}px, 0) scale(${v.scale})`;
  }, []);

  const reset = React.useCallback(
    (animate = false) => {
      view.current = { scale: 1, tx: 0, ty: 0 };
      apply(animate);
      setZoomed(false);
    },
    [apply],
  );

  /** Zoom to `target`, keeping the point under (clientX, clientY) pinned. */
  const zoomTo = React.useCallback(
    (target: number, clientX: number, clientY: number, animate = false) => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const cx = clientX - rect.left - rect.width / 2;
      const cy = clientY - rect.top - rect.height / 2;

      const v = view.current;
      const next = clamp(target, MIN_SCALE, MAX_SCALE);
      const ratio = next / v.scale;

      // Pure math on one object — no nested state updaters, so a double
      // invocation can never compound the offset.
      view.current = {
        scale: next,
        tx: cx - (cx - v.tx) * ratio,
        ty: cy - (cy - v.ty) * ratio,
      };
      clampPan();
      apply(animate);
      setZoomed(next > 1);
    },
    [apply, clampPan],
  );

  const step = React.useCallback(
    (delta: number) => {
      if (count < 2) return;
      const next = (i + delta + count) % count;
      setI(next);
      onIndexChange?.(next);
    },
    [count, i, onIndexChange],
  );

  // Reset zoom whenever the shown image changes. This must NOT also echo `i`
  // back via `onIndexChange`: the effect below seeds `i` from the parent's
  // `index` every time the overlay opens, using whatever `index` the parent
  // happens to be on at that instant (e.g. advanced by the gallery's
  // autoplay while the lightbox was closed). If this effect echoed that back,
  // the two effects would each "correct" the other's update on every commit —
  // `i` and the parent's active frame ping-ponging forever (Maximum update
  // depth exceeded). Callers are notified of an index change only where the
  // lightbox itself originates one: `step()` and the thumbnail rail below.
  React.useEffect(() => {
    if (!open) return;
    reset(false);
  }, [i, open, reset]);

  // Sync from the parent when the overlay is (re)opened on a different frame.
  React.useEffect(() => {
    if (open) setI(index);
  }, [open, index]);

  // Lock page scroll for as long as the overlay is up.
  React.useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, step]);

  // Wheel must be a NON-PASSIVE native listener. React's synthetic onWheel is
  // registered passively, so preventDefault() there is ignored and the page
  // scrolls behind the overlay while zooming.
  React.useEffect(() => {
    const stage = stageRef.current;
    if (!open || !stage) return;
    const onWheel = (e: WheelEvent) => {
      if (isVideoUrl(images[i])) return; // no zoom on a video
      e.preventDefault();
      zoomTo(view.current.scale * Math.exp(-e.deltaY * 0.0022), e.clientX, e.clientY);
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [open, zoomTo, images, i]);

  // Preload the neighbours so a swipe inside the viewer is instant.
  React.useEffect(() => {
    if (!open || count < 2) return;
    [(i + 1) % count, (i - 1 + count) % count].forEach((n) => {
      if (isVideoUrl(images[n])) return; // never prefetch a whole video
      const im = new Image();
      im.src = images[n];
    });
  }, [open, i, count, images]);

  // ── Pointer handling ───────────────────────────────────────────────────────

  const onPointerDown = (e: React.PointerEvent) => {
    // A video owns its pointer (play/pause/scrub): no pan, pinch or swipe on it.
    if (isVideoUrl(images[i])) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved.current = 0;

    if (pointers.current.size === 1) {
      const v = view.current;
      panStart.current = { x: e.clientX, y: e.clientY, tx: v.tx, ty: v.ty };
    } else if (pointers.current.size === 2) {
      panStart.current = null;
      const [a, b] = [...pointers.current.values()];
      pinchStart.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale: view.current.scale };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.current.size === 2 && pinchStart.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      moved.current = TAP_SLOP_PX + 1;
      zoomTo(
        pinchStart.current.scale * (dist / pinchStart.current.dist),
        (a.x + b.x) / 2,
        (a.y + b.y) / 2,
      );
      return;
    }

    if (pointers.current.size === 1 && panStart.current) {
      const dx = e.clientX - panStart.current.x;
      const dy = e.clientY - panStart.current.y;
      moved.current = Math.max(moved.current, Math.hypot(dx, dy));

      if (view.current.scale > 1) {
        view.current.tx = panStart.current.tx + dx;
        view.current.ty = panStart.current.ty + dy;
        clampPan();
        apply();
      } else if (count > 1) {
        // At 1x a horizontal drag previews the swipe.
        imgRef.current!.style.transition = "none";
        imgRef.current!.style.transform = `translate3d(${dx * 0.35}px, 0, 0) scale(1)`;
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const start = panStart.current;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchStart.current = null;
    if (pointers.current.size > 0) return;

    panStart.current = null;
    const dx = start ? e.clientX - start.x : 0;

    // A 1x horizontal swipe changes image; anything else settles back.
    if (view.current.scale === 1 && count > 1 && start) {
      const width = stageRef.current?.clientWidth ?? 1;
      if (Math.abs(dx) > width * SWIPE_RATIO) {
        step(dx < 0 ? 1 : -1);
        return;
      }
      apply(true);
    }

    // Double-tap (touch has no native dblclick).
    if (moved.current <= TAP_SLOP_PX && e.pointerType === "touch") {
      const now = Date.now();
      if (now - lastTap.current < DOUBLE_TAP_MS) {
        zoomTo(view.current.scale > 1 ? 1 : DOUBLE_SCALE, e.clientX, e.clientY, true);
        lastTap.current = 0;
      } else {
        lastTap.current = now;
      }
    }
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (isVideoUrl(images[i])) return;
    zoomTo(view.current.scale > 1 ? 1 : DOUBLE_SCALE, e.clientX, e.clientY, true);
  };

  /** Click on empty backdrop closes; a click that was really a drag does not. */
  const onStageClick = (e: React.MouseEvent) => {
    if (moved.current > TAP_SLOP_PX) return;
    if (e.target === stageRef.current) onClose();
  };

  if (!open || count === 0) return null;

  const navBtn =
    "absolute top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white backdrop-blur-md transition-colors hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white";

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Close */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="absolute end-3 top-3 z-20 grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white backdrop-blur-md transition-colors hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:end-5 sm:top-5"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5" aria-hidden>
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>

      {/* Zoom readout — also the affordance that this thing zooms at all. */}
      <div className="pointer-events-none absolute start-3 top-3 z-20 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md sm:start-5 sm:top-5">
        {Math.round((zoomed ? view.current.scale : 1) * 100)}%
        {count > 1 && <span className="ms-2 opacity-70">{i + 1}/{count}</span>}
      </div>

      <div
        ref={stageRef}
        className="relative flex h-full w-full touch-none select-none items-center justify-center overflow-hidden"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
        onClick={onStageClick}
      >
        {isVideoUrl(images[i]) ? (
          <div
            key={images[i]}
            // Leave room for the thumbnail strip so it never covers the controls.
            className={cn(
              "w-[92vw] overflow-hidden rounded-[var(--radius-md)]",
              count > 1 ? "h-[calc(100dvh-9rem)]" : "h-[88vh]",
            )}
          >
            <GalleryVideo src={images[i]} title={title} autoPlay />
          </div>
        ) : (
          <img
            ref={imgRef}
            key={images[i]}
            src={images[i]}
            alt={title}
            draggable={false}
            className="max-h-[88vh] max-w-[92vw] object-contain will-change-transform"
            style={{ transform: "translate3d(0px, 0px, 0) scale(1)", cursor: zoomed ? "grab" : "zoom-in" }}
          />
        )}
      </div>

      {count > 1 && (
        <>
          <button type="button" onClick={() => step(-1)} aria-label="Previous image" className={cn(navBtn, "start-2 sm:start-4")}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 rtl:rotate-180" aria-hidden>
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <button type="button" onClick={() => step(1)} aria-label="Next image" className={cn(navBtn, "end-2 sm:end-4")}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 rtl:rotate-180" aria-hidden>
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>

          {/* Thumbnail rail — jump straight to a frame without cycling. */}
          <div className="absolute inset-x-0 bottom-0 z-20 flex justify-center pb-3">
            <div className="cs-scroll-thin flex max-w-[92vw] gap-2 overflow-x-auto rounded-full bg-black/40 p-2 backdrop-blur-md">
              {images.map((src, n) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => {
                    setI(n);
                    onIndexChange?.(n);
                  }}
                  aria-label={`Image ${n + 1}`}
                  aria-current={n === i}
                  className={cn(
                    "h-11 w-11 shrink-0 overflow-hidden rounded-lg border-2 transition-colors",
                    n === i ? "border-white" : "border-transparent opacity-60 hover:opacity-100",
                  )}
                >
                  {isVideoUrl(src) ? (
                    <video src={`${src}#t=0.1`} muted playsInline preload="metadata" className="pointer-events-none h-full w-full object-cover" />
                  ) : (
                    <img src={src} alt="" className="h-full w-full object-cover" draggable={false} />
                  )}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}
