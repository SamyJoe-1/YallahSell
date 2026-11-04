"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 103 — Cloudflare Turnstile, the bot challenge in front of every public
 * order / report form. The API refuses those mutations without a valid token
 * whenever `TURNSTILE_SECRET_KEY` is set on the backend.
 *
 * `appearance: "interaction-only"`: a real visitor normally sees NOTHING — the
 * widget only shows when Cloudflare wants a click. Off (renders nothing, token
 * null) when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is not baked into the build, so
 * local dev keeps working; the backend then also has no secret.
 *
 * A token is single-use: after every submit attempt the caller must `reset()`
 * so a retry gets a fresh one.
 */

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = SCRIPT;
      s.async = true;
      s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => {
        loading = null;
        reject(new Error("turnstile script failed"));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

export const turnstileEnabled = SITE_KEY !== "";

export interface TurnstileHandle {
  /** The current token, waiting up to `ms` for the challenge to finish. */
  token(ms?: number): Promise<string | null>;
  reset(): void;
}

export function useTurnstile(locale?: string): {
  /** Callback ref: the widget mounts whenever the box appears (e.g. after the
   *  cart hydrates), not only on first render. */
  ref: (el: HTMLDivElement | null) => void;
  handle: TurnstileHandle;
} {
  const [el, ref] = useState<HTMLDivElement | null>(null);
  const widget = useRef<string | null>(null);
  const current = useRef<string | null>(null);

  useEffect(() => {
    if (!SITE_KEY || !el) return;
    let cancelled = false;
    loadScript()
      .then(() => {
        if (cancelled || !window.turnstile) return;
        widget.current = window.turnstile.render(el, {
          sitekey: SITE_KEY,
          appearance: "interaction-only",
          language: locale === "ar" ? "ar" : "auto",
          callback: (t: string) => {
            current.current = t;
          },
          "expired-callback": () => {
            current.current = null;
          },
          "error-callback": () => {
            current.current = null;
          },
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, [el, locale]);

  const token = useCallback(async (ms = 8000): Promise<string | null> => {
    if (!SITE_KEY) return null;
    const until = Date.now() + ms;
    while (!current.current && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 200));
    }
    return current.current;
  }, []);

  const reset = useCallback(() => {
    current.current = null;
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
  }, []);

  return { ref, handle: { token, reset } };
}

/** The mount point. Empty (zero height) unless Cloudflare asks for a click. */
export function TurnstileBox({ boxRef }: { boxRef: (el: HTMLDivElement | null) => void }) {
  if (!SITE_KEY) return null;
  return <div ref={boxRef} className="cf-turnstile-box" style={{ margin: "8px 0" }} />;
}
