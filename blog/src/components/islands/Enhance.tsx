"use client";

import { useEffect } from "react";

/**
 * Small, page-wide enhancements by event delegation (one listener, no
 * per-element hydration):
 *  - YouTube facades (.yt-lite) become the real privacy-mode player on click,
 *    so a page with five videos ships zero player JS until one is played.
 */
export function Enhance() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const box = (e.target as HTMLElement).closest<HTMLElement>(".yt-lite");
      if (!box || box.querySelector("iframe")) return;
      const id = box.dataset.yt;
      if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return;
      const f = document.createElement("iframe");
      f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
      f.allow = "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture";
      f.allowFullscreen = true;
      f.title = box.querySelector("img")?.alt ?? "Video";
      box.appendChild(f);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
