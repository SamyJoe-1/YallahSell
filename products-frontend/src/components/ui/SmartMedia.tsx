"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { isVideoUrl } from "@/lib/media";
import { SmartImg } from "./SmartImg";
import { GalleryVideo } from "./GalleryVideo";

/**
 * One gallery entry: an image, or a video when the URL is one.
 *
 * `mode`:
 *   thumb  rail/strip tile — a muted, paused first frame with a play badge.
 *          `preload="metadata"` + `#t=0.1` fetches just enough to paint a frame,
 *          not the whole file, so a rail of videos costs almost nothing.
 *   stage  the big frame — `GalleryVideo`, the branded zero-dependency player.
 */
export function SmartMedia({
  src,
  alt,
  mode,
  className,
  active,
  eager,
  onPlayingChange,
  ...rest
}: Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src" | "alt"> & {
  src: string;
  alt: string;
  mode: "thumb" | "stage";
  /** stage video only — see GalleryVideo. */
  active?: boolean;
  eager?: boolean;
  onPlayingChange?: (playing: boolean) => void;
}) {
  if (!isVideoUrl(src)) {
    return <SmartImg src={src} alt={alt} className={className} {...rest} />;
  }

  if (mode === "thumb") {
    return (
      <span className="relative block h-full w-full">
        <video
          src={`${src}#t=0.1`}
          muted
          playsInline
          preload="metadata"
          aria-label={alt || undefined}
          className={cn("pointer-events-none", className)}
        />
        <span
          aria-hidden="true"
          className="absolute inset-0 grid place-items-center bg-black/25"
        >
          <span className="grid h-6 w-6 place-items-center rounded-full bg-[image:var(--brand-grad)] shadow ring-1 ring-white/30">
            <svg viewBox="0 0 24 24" className="ms-px h-3 w-3 text-white" fill="currentColor">
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
        </span>
      </span>
    );
  }

  return (
    <GalleryVideo
      src={src}
      title={alt}
      active={active}
      eager={eager}
      onPlayingChange={onPlayingChange}
    />
  );
}
