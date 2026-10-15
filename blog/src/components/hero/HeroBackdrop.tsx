"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const HeroScene = dynamic(() => import("./HeroScene"), { ssr: false });

interface NavigatorHints {
  connection?: { saveData?: boolean };
  deviceMemory?: number;
}

/**
 * Decides whether the three.js scene runs at all, and WHEN.
 *
 * The scene's chunk is requested only after the browser is idle — after LCP
 * and hydration — so it can never compete with the article for the network or
 * the main thread. Users who asked for less (reduced motion, Save-Data) or
 * can't afford it (≤ 2GB RAM) keep the static wash, which looks finished on
 * its own. Phones never run it (the scene's box is `hidden` below md).
 */
export function HeroBackdrop() {
  const [on, setOn] = useState(false);

  useEffect(() => {
    const nav = navigator as Navigator & NavigatorHints;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (window.matchMedia("(max-width: 767px)").matches) return;
    if (nav.connection?.saveData) return;
    if (typeof nav.deviceMemory === "number" && nav.deviceMemory <= 2) return;
    const go = () => setOn(true);
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(go, { timeout: 3500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = setTimeout(go, 1800);
    return () => clearTimeout(t);
  }, []);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
      {/* Static layer — paints with the HTML, zero JS. Barely-there wash. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(50% 120% at 100% 0%, color-mix(in oklab, var(--brand) 9%, transparent), transparent 70%), radial-gradient(35% 90% at 85% 100%, color-mix(in oklab, #ffb642 12%, transparent), transparent 70%)",
        }}
      />
      {/* The scene lives on the far side only and fades out toward the text,
          so the headline always sits on clean background. */}
      <div
        className="absolute inset-y-0 end-0 hidden w-3/5 md:block"
        style={{
          WebkitMaskImage: "linear-gradient(to left, #000 35%, transparent)",
          maskImage: "linear-gradient(to left, #000 35%, transparent)",
        }}
      >
        {on && <HeroScene />}
      </div>
    </div>
  );
}
