"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Drop-in replacement for `<img>` that shows an animated skeleton until the
 * image has actually finished downloading, then reveals it.
 *
 * Renders exactly ONE element — no wrapper. That is deliberate: HeroSlider's
 * image must remain a direct child of `<picture>` for its `<source>` media
 * switching to work, and every other call site sizes the image with
 * `h-full w-full object-cover` against an already-sized parent. Adding a
 * wrapper would have broken the first and risked layout drift in the rest.
 *
 * How the reveal works:
 * - While loading, the element paints `.cs-skeleton` — its own animated
 *   background. There are no pixels yet, so the shimmer is what you see.
 * - `onLoad` fires only when the image is fully decoded, which is the "100%
 *   downloaded" moment. The skeleton class is dropped and `.cs-media-in` fades
 *   the real pixels in once.
 * - `onError` also clears it. A broken URL must not leave a tile shimmering
 *   forever, which reads as "still loading" and never resolves.
 *
 * Ordering falls out of `loading="lazy"` (the default here): images decode as
 * they enter the viewport, so they resolve top-to-bottom and the ones below
 * the fold sit as skeletons until reached. Lazy images are also excluded from
 * the window load event, so a page full of thumbnails no longer keeps the
 * browser tab spinning.
 *
 * Pass `priority` for the LCP image (the first hero slide): eager loading plus
 * `fetchPriority="high"`, so it is never queued behind lazy thumbnails.
 */
export function SmartImg({
  src,
  alt,
  className,
  priority = false,
  ...rest
}: Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src" | "alt"> & {
  src: string;
  alt: string;
  priority?: boolean;
}) {
  const [settled, setSettled] = React.useState(false);

  // A cached image can complete before React attaches onLoad — the event never
  // fires and the tile would shimmer over a fully painted image. Checking
  // `complete` on mount closes that race (common on back-navigation).
  const ref = React.useCallback((node: HTMLImageElement | null) => {
    if (node?.complete) setSettled(true);
  }, []);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src={src}
      alt={alt}
      draggable={false}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      // Decode off the main thread so a burst of thumbnails cannot jank scroll.
      decoding="async"
      onLoad={() => setSettled(true)}
      onError={() => setSettled(true)}
      className={cn(settled ? "cs-media-in" : "cs-skeleton", className)}
      {...rest}
    />
  );
}
