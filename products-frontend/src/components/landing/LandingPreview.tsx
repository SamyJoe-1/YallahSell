"use client";

import * as React from "react";
import type { LandingPage } from "@/lib/landing";
import { LandingView } from "./LandingView";

/**
 * The dashboard's LIVE landing-page preview (`/lp/preview`, framed by the
 * product editor). It renders the page with the very component the public page
 * uses (`LandingView`), from a document the editor posts in on every change —
 * nothing here re-draws the layout.
 *
 * Messages (window.postMessage):
 *   in   { type: "lp-preview", page }   draw this document
 *   out  { type: "lp-preview-ready" }   sent on mount; the editor answers
 *
 * TRUST: accepted only from the window that frames this page AND an
 * allow-listed origin (the dashboard's), exactly like the store preview. The
 * route also sends `frame-ancestors` (next.config.ts).
 *
 * The preview is a picture, not a session: forms never submit, links never
 * navigate, and the document is posted with no pixels — nothing here can place
 * an order or fire an ad event.
 */
/** A preview that cannot draw says why, instead of going blank. */
class PreviewBoundary extends React.Component<{ children: React.ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { err: e instanceof Error ? e.message : String(e) };
  }
  render() {
    return this.state.err ? (
      <pre style={{ whiteSpace: "pre-wrap", padding: 12, fontSize: 11, color: "#b00020" }}>{this.state.err}</pre>
    ) : (
      this.props.children
    );
  }
}

export function LandingPreview({ allowedOrigins }: { allowedOrigins: string[] }) {
  const [page, setPage] = React.useState<LandingPage | null>(null);
  const root = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (window.parent === window) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window.parent || !allowedOrigins.includes(e.origin)) return;
      const d = e.data as { type?: string; page?: LandingPage } | null;
      if (d?.type === "lp-preview" && d.page && typeof d.page === "object") {
        setPage({ ...d.page, pixels: [], store: null });
      }
    };
    window.addEventListener("message", onMessage);
    window.parent.postMessage({ type: "lp-preview-ready" }, "*");
    return () => window.removeEventListener("message", onMessage);
  }, [allowedOrigins]);

  React.useEffect(() => {
    const el = root.current;
    if (!el) return;
    const stop = (e: Event) => {
      const t = e.target as HTMLElement | null;
      // Gallery arrows, variety chips, FAQ rows and the like still work —
      // they are how the seller sees every state of the page.
      if (e.type === "submit" || t?.closest("a[href]")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    el.addEventListener("click", stop, true);
    el.addEventListener("submit", stop, true);
    return () => {
      el.removeEventListener("click", stop, true);
      el.removeEventListener("submit", stop, true);
    };
  }, [page]);

  if (!page) return <div className="grid min-h-dvh place-items-center text-sm opacity-60">…</div>;
  return (
    <div ref={root}>
      <PreviewBoundary>
        <LandingView page={page} />
      </PreviewBoundary>
    </div>
  );
}
