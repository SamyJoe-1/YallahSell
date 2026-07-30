"use client";

import * as React from "react";
import { usePathname } from "next/navigation";

/**
 * Re-asserts the theme class on <html> after hydration.
 *
 * Same failure mode `LocaleProvider` already guards against for lang/dir: the
 * pre-paint script in the root layout adds `.dark` before first paint, but that
 * class is not part of the server-rendered `<html className>`, so when React
 * reconciles the root element it drops it. The page paints dark, then flips to
 * light a moment later while every toggle component still reports "dark" —
 * because their state was read from the class before React clobbered it.
 *
 * localStorage is the source of truth here, exactly as in the pre-paint script,
 * so the two can never disagree. Re-running on pathname change covers client
 * navigations that re-render the root as well as the initial hydration.
 *
 * Renders nothing; it exists purely for the effect.
 */
export function ThemeGuard() {
  const pathname = usePathname();

  React.useEffect(() => {
    try {
      const stored = localStorage.getItem("cs-theme");
      const dark = stored
        ? stored === "dark"
        : window.matchMedia("(prefers-color-scheme: dark)").matches;
      const root = document.documentElement;
      // Guarded so we never write an identical class list — a no-op mutation
      // would still notify any MutationObserver watching the element.
      if (root.classList.contains("dark") !== dark) {
        root.classList.toggle("dark", dark);
      }
    } catch {
      /* localStorage unavailable (private mode / blocked) — keep the paint-time class */
    }
  }, [pathname]);

  return null;
}
