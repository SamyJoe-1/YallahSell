"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { isLocalized, stripLocale } from "@/lib/marketing/routes";

/**
 * Mounts the app-wide feedback hosts (toasts, connection banner, diagnostics +
 * perf telemetry).
 *
 * Dashboard / auth routes mount them IMMEDIATELY — a toast fired by the first
 * action must have somewhere to land, exactly as before.
 *
 * PUBLIC marketing pages have no toasts, no API polling, no telemetry worth
 * delaying paint for, so there the hosts are loaded as a lazy chunk only AFTER
 * the window `load` event, on an idle callback. Those ~60 KB of JavaScript
 * then no longer sit in the page's loading critical path (measured: they were
 * part of the bundle that every public visitor downloaded before first paint).
 */
const Hosts = React.lazy(() => import("./AppHosts"));

function isPublicMarketingPath(pathname: string): boolean {
  const p = stripLocale(pathname);
  return isLocalized(p) || p.startsWith("/services/");
}

export function DeferredHosts() {
  const pathname = usePathname() ?? "/";
  const publicPage = isPublicMarketingPath(pathname);
  const [ready, setReady] = React.useState(!publicPage);

  React.useEffect(() => {
    if (!publicPage) {
      setReady(true);
      return;
    }
    const idle = (fn: () => void) => {
      const w = window as Window & {
        requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
      };
      if (w.requestIdleCallback) w.requestIdleCallback(fn, { timeout: 4000 });
      else setTimeout(fn, 1500);
    };
    const go = () => idle(() => setReady(true));
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
    return () => window.removeEventListener("load", go);
  }, [publicPage]);

  if (!ready) return null;
  return (
    <React.Suspense fallback={null}>
      <Hosts />
    </React.Suspense>
  );
}
