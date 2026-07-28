"use client";

import * as React from "react";

/**
 * The mobile breakpoint for the table system: ≤727px switches from a table to
 * cards and moves every control into the bottom bar.
 *
 * `matchMedia`, not a resize listener: the browser evaluates the query itself
 * and fires only when the ANSWER changes, so dragging a window edge is a
 * handful of events rather than one per animation frame with a React render
 * behind each.
 *
 * SSR SAFETY — `useSyncExternalStore` with an explicit server snapshot of
 * `false`. The server has no viewport, so it must commit to one answer; picking
 * "desktop" means the first paint is the table, and the swap to cards happens
 * in the same tick as hydration. Reading `window` during render instead would
 * be a hydration mismatch on every phone.
 */
const QUERY = "(max-width: 727px)";

/** Generic media-query subscription. Same SSR contract as `useIsMobile`. */
export function useMediaQuery(query: string): boolean {
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      if (typeof window === "undefined") return () => undefined;
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export function useIsMobile(): boolean {
  return useMediaQuery(QUERY);
}

/**
 * Below 360px the action bar cannot hold everything at once.
 *
 * Measured at 320px: filter (44) + export (44) + search (44) + the centre
 * cluster (52 FAB + two reserved 44 side slots) overruns the bar by 11px, and
 * the cluster collides with the export button. Shrinking the touch targets
 * would fix the arithmetic by breaking the 44px accessibility floor, which is
 * not a trade worth making — so the secondary action leaves the cluster
 * instead, and the primary keeps the exact centre it is supposed to have.
 */
export function useTightBar(): boolean {
  return useMediaQuery("(max-width: 359px)");
}
