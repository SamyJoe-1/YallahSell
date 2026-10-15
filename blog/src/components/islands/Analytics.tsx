"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { send } from "@/lib/beacon";

/**
 * First-party pageview + engagement counter. No cookies, no third party.
 *
 *  pv   on every route (incl. client navigations), with the tab-session's
 *       pageview index `n` (sessionStorage) — n=1 is a session start, n=2
 *       marks the session as not-bounced.
 *  eng  once per article view, when the page is hidden/left: foreground
 *       seconds (paused while the tab is hidden) and max scroll depth through
 *       the <article> body — the "did they actually read it" numbers.
 *
 * The post id/locale come from data-* on <article data-post-id> so this one
 * island serves every page type.
 */
export function Analytics({ locale }: { locale: string }) {
  const pathname = usePathname();

  useEffect(() => {
    let n = 1;
    try {
      n = Number(sessionStorage.getItem("ys-n") ?? "0") + 1;
      sessionStorage.setItem("ys-n", String(n));
    } catch {
      /* storage blocked: every view counts as a session start */
    }
    const article = document.querySelector<HTMLElement>("article[data-post-id]");
    const postId = article?.dataset.postId ?? null;
    const params = new URLSearchParams(window.location.search);
    send({
      t: "pv",
      p: postId,
      l: locale,
      r: n === 1 ? document.referrer || undefined : undefined,
      u: params.get("utm_source") ?? undefined,
      n,
    });
    if (!article || !postId) return;

    let visibleMs = 0;
    let since = document.visibilityState === "visible" ? performance.now() : 0;
    let maxDepth = 0;
    let sent = false;

    const measure = () => {
      const r = article.getBoundingClientRect();
      const seen = window.innerHeight - r.top;
      const pct = r.height > 0 ? Math.min(100, Math.max(0, (seen / r.height) * 100)) : 0;
      if (pct > maxDepth) maxDepth = pct;
    };
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        measure();
      });
    };
    const flush = () => {
      if (since) {
        visibleMs += performance.now() - since;
        since = 0;
      }
      if (sent) return;
      sent = true;
      measure();
      send({ t: "eng", p: postId, l: locale, s: Math.round(visibleMs / 1000), d: Math.round(maxDepth) });
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") flush();
      else if (!since) since = performance.now();
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", flush);
    return () => {
      flush(); // client navigation away from the article
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", flush);
    };
  }, [pathname, locale]);

  return null;
}
