"use client";

import * as React from "react";
import type { Locale } from "@/lib/i18n-core";
import { markYearPopupSeen, yearPopupDue } from "./gate";

/** Scene, copy and CSS: downloaded only by a visitor who is about to see it. */
const YearPopupDialog = React.lazy(() => import("./YearPopupDialog"));

const DELAY_MS = 1500;

/**
 * On screen, not merely in the page: the notification and filter panels stay
 * mounted while closed, parked outside the viewport.
 */
function onScreen(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return (
    r.width > 0 &&
    r.right > 0 &&
    r.left < window.innerWidth &&
    r.bottom > 0 &&
    r.top < window.innerHeight &&
    getComputedStyle(el).visibility !== "hidden"
  );
}

/** Another dialog is open, or someone is typing: not the moment. */
function busy(): boolean {
  return (
    [...document.querySelectorAll('[aria-modal="true"]')].some(onScreen) ||
    document.activeElement?.matches("input, textarea, select, [contenteditable='true']") === true
  );
}

/**
 * Decides once per page load whether the "products of the year" pop-up opens.
 * Mount it behind FESTIVE only. Never server-rendered, and it waits for `load`,
 * so it costs the page itself nothing.
 */
export function YearPopup({ locale, newTab = false }: { locale: Locale; newTab?: boolean }) {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    let timer: number | undefined;
    const start = (): void => {
      timer = window.setTimeout(() => {
        // Asked now, not on mount: another tab may have shown it meanwhile.
        if (busy() || !yearPopupDue()) return;
        markYearPopupSeen();
        setOpen(true);
      }, DELAY_MS);
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("load", start);
    };
  }, []);

  if (!open) return null;
  return (
    <React.Suspense fallback={null}>
      <YearPopupDialog locale={locale} newTab={newTab} onClose={() => setOpen(false)} />
    </React.Suspense>
  );
}
