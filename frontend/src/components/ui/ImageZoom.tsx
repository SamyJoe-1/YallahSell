"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

/**
 * Click-to-enlarge for any image that is shown small — product photos, order
 * line thumbnails, banner art, category / collection covers. One component,
 * used everywhere.
 *
 *   <ImageZoom src={p.thumbnail} alt={p.name} className="h-8 w-8 rounded object-cover" />
 *
 * The thumbnail renders a plain <img> (matching the rest of the dashboard —
 * next/image buys nothing for a 32px cell) with a zoom-in cursor. Clicking it
 * opens a large, chrome-less overlay: no panel, no border, no header — just the
 * scrim and the image. Click anywhere off the image, or press Escape, to close.
 * Click / double-click the image, or scroll the wheel over it, to zoom; when
 * zoomed past 1× you can drag to pan.
 *
 * PORTAL + z-[100] so it clears the Modal shell (z-[90]) and never inherits a
 * table cell's overflow / transform / stacking context. The trigger stops click
 * propagation so a zoom never also fires the row / card it sits inside.
 *
 * For a trigger that is NOT the image itself (a "preview" button next to a
 * banner field, say), use the controlled <ImageZoomOverlay> directly.
 */

export interface ImageZoomProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, "onClick"> {
  src: string;
  alt?: string;
  /** Full-resolution source for the overlay, when the thumb `src` is a smaller variant. */
  zoomSrc?: string;
  /** Extra classes for the wrapper. */
  wrapperClassName?: string;
  /**
   * `"button"` (default) renders a real <button>. `"inline"` renders a
   * `role="button"` <span> instead — use it when the thumbnail sits INSIDE
   * another <button>/<a>, where a nested <button> is invalid HTML.
   */
  trigger?: "button" | "inline";
}

export function ImageZoom({
  src,
  alt = "",
  zoomSrc,
  wrapperClassName,
  className,
  trigger = "button",
  ...imgProps
}: ImageZoomProps): React.JSX.Element {
  const [open, setOpen] = React.useState(false);

  const label = alt ? `Enlarge image: ${alt}` : "Enlarge image";
  // Inline `cursor` — beats the global `button:not(:disabled){cursor:pointer}`
  // in globals.css by specificity, with no dependency on a Tailwind class being
  // generated. Set on the <img> too so the pixels the pointer is actually over
  // show the zoom lens.
  const openZoom = (e: React.SyntheticEvent): void => {
    e.stopPropagation();
    e.preventDefault();
    setOpen(true);
  };

  const inner = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- dashboard convention: plain <img> for thumbnails */}
      <img
        src={src}
        alt={alt}
        style={{ cursor: "zoom-in" }}
        className={className}
        {...imgProps}
      />
      <ImageZoomOverlay
        src={zoomSrc ?? src}
        alt={alt}
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  );

  const shared =
    "block overflow-hidden border-0 bg-transparent p-0 leading-none outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand,#2563eb)] focus-visible:ring-offset-1";

  if (trigger === "inline") {
    return (
      <span
        role="button"
        tabIndex={0}
        aria-label={label}
        onClick={openZoom}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") openZoom(e);
        }}
        style={{ cursor: "zoom-in" }}
        className={cn(shared, wrapperClassName)}
      >
        {inner}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={openZoom}
      aria-label={label}
      style={{ cursor: "zoom-in" }}
      className={cn(shared, wrapperClassName)}
    >
      {inner}
    </button>
  );
}

export interface ImageZoomOverlayProps {
  src: string;
  alt?: string;
  open: boolean;
  onClose: () => void;
}

export function ImageZoomOverlay({
  src,
  alt = "",
  open,
  onClose,
}: ImageZoomOverlayProps): React.JSX.Element | null {
  // Escape closes; the page behind stops scrolling. Undone on close / unmount.
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  // `open` is always false on the server and on the first client render (it
  // only flips on a user click), so there is no portal to mismatch on hydration.
  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 sm:p-8"
      onPointerDown={(e) => {
        // A press that lands on the scrim itself (not the image) closes.
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={alt || "Image preview"}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="absolute end-3 top-3 z-[1] rounded-full bg-black/40 px-2.5 py-1 text-lg leading-none text-white/90 outline-none hover:bg-black/60 focus-visible:ring-2 focus-visible:ring-white/70"
      >
        ✕
      </button>
      {/* Keyed on src: a new image, or a fresh open, mounts a clean stage at 1×. */}
      <ZoomStage key={src} src={src} alt={alt} />
    </div>,
    document.body,
  );
}

const MIN_SCALE = 1;
const MAX_SCALE = 6;
const CLICK_ZOOM = 2.5;

const clamp = (n: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, n));

/**
 * The zoom/pan surface. Kept as its own component so that closing the overlay
 * unmounts it and the transform state resets for free — no reset effect.
 */
function ZoomStage({
  src,
  alt,
}: {
  src: string;
  alt: string;
}): React.JSX.Element {
  const frameRef = React.useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = React.useState(1);
  const [tx, setTx] = React.useState(0);
  const [ty, setTy] = React.useState(0);
  const [panning, setPanning] = React.useState(false);

  // Pointer-drag state that must not trigger re-renders on every move.
  const drag = React.useRef({
    id: -1,
    moved: false,
    startX: 0,
    startY: 0,
    baseTx: 0,
    baseTy: 0,
  });

  // Wheel = zoom toward the cursor. React's onWheel is passive, so it cannot
  // preventDefault the page scroll — bind natively with { passive: false }.
  React.useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;

    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      const rect = frame.getBoundingClientRect();
      const px = e.clientX - rect.left - rect.width / 2;
      const py = e.clientY - rect.top - rect.height / 2;

      setScale((prev) => {
        const next = clamp(prev * (1 - e.deltaY * 0.0016), MIN_SCALE, MAX_SCALE);
        const ratio = next / prev;
        if (next === MIN_SCALE) {
          setTx(0);
          setTy(0);
        } else {
          setTx((p) => px - (px - p) * ratio);
          setTy((p) => py - (py - p) * ratio);
        }
        return next;
      });
    };

    frame.addEventListener("wheel", onWheel, { passive: false });
    return () => frame.removeEventListener("wheel", onWheel);
  }, []);

  const onPointerDown = (e: React.PointerEvent): void => {
    if (e.button !== 0) return;
    drag.current = {
      id: e.pointerId,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      baseTx: tx,
      baseTy: ty,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent): void => {
    const d = drag.current;
    if (d.id !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) > 4) {
      d.moved = true;
      if (scale > 1) setPanning(true);
    }
    if (d.moved && scale > 1) {
      setTx(d.baseTx + dx);
      setTy(d.baseTy + dy);
    }
  };

  const onPointerUp = (e: React.PointerEvent): void => {
    const d = drag.current;
    if (d.id !== e.pointerId) return;
    drag.current = { ...d, id: -1 };
    setPanning(false);
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    // A press that never moved is a click: toggle zoom, do not close.
    if (d.moved) return;
    if (scale > 1) {
      setScale(1);
      setTx(0);
      setTy(0);
      return;
    }
    const rect = frameRef.current?.getBoundingClientRect();
    if (rect) {
      const px = e.clientX - rect.left - rect.width / 2;
      const py = e.clientY - rect.top - rect.height / 2;
      setTx(px - px * CLICK_ZOOM);
      setTy(py - py * CLICK_ZOOM);
    }
    setScale(CLICK_ZOOM);
  };

  return (
    <div
      ref={frameRef}
      className="relative flex max-h-full max-w-full touch-none select-none items-center justify-center overflow-hidden"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{ cursor: scale > 1 ? (panning ? "grabbing" : "grab") : "zoom-in" }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- overlay shows a caller-supplied URL at natural size */}
      <img
        src={src}
        alt={alt}
        draggable={false}
        className="max-h-[92vh] max-w-[92vw] object-contain"
        style={{
          transform: `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`,
          transition: panning ? "none" : "transform 140ms ease-out",
          willChange: "transform",
        }}
      />
    </div>
  );
}
