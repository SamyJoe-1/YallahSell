"use client";

import * as React from "react";
import { deviceIdentity, OrderRefusal } from "@/lib/order-guard";

/**
 * 103/104 — Cloudflare Turnstile, shown ONLY when the API asks for it.
 *
 * The abuse engine lets a visitor's first 3 attempts through unchallenged and
 * answers the 4th (or any attempt from a flagged IP / a non-browser client)
 * with `reason: "challenge"`. `useOrderGuard` then mounts the widget, waits
 * for the visitor to pass it, and resubmits the SAME payload with the token —
 * the customer never re-types anything.
 *
 * Off when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is not baked into the build: a
 * challenge refusal is then shown as its message (the API only asks when it
 * has a secret, so the two are set together).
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
  if (typeof window === "undefined" || window.turnstile) return Promise.resolve();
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

const COPY = {
  ar: {
    check: "تحقق سريع للأمان قبل إرسال طلبك",
    limitTitle: "وصلت للحد اليومي",
    limitBody: "لا يمكن إرسال طلب آخر بهذا الرقم اليوم. تواصل مع المتجر على واتساب وسيساعدك.",
    whatsapp: "تواصل عبر واتساب",
    close: "إغلاق",
  },
  en: {
    check: "Quick security check before we send your order",
    limitTitle: "Daily limit reached",
    limitBody: "This number can't place another order today. Message the store on WhatsApp and they'll help you.",
    whatsapp: "Chat on WhatsApp",
    close: "Close",
  },
};

export interface GuardExtra {
  deviceId: string;
  fingerprint?: string;
  captchaToken?: string | null;
}

/**
 * Wrap a submit: `await guard.run((extra) => submitX({ ...payload, ...extra }))`.
 * Render `guard.ui` inside the form (challenge box + WhatsApp popup).
 */
export function useOrderGuard(locale?: string): {
  run<T>(send: (extra: GuardExtra) => Promise<T>): Promise<T>;
  ui: React.ReactNode;
} {
  const t = COPY[locale === "en" ? "en" : "ar"];
  const [challenge, setChallenge] = React.useState(false);
  const [limit, setLimit] = React.useState<{ whatsapp: string | null } | null>(null);
  const [el, setEl] = React.useState<HTMLDivElement | null>(null);
  const widget = React.useRef<string | null>(null);
  const waiter = React.useRef<((token: string) => void) | null>(null);

  React.useEffect(() => {
    if (!challenge || !SITE_KEY || !el) return;
    let cancelled = false;
    loadScript()
      .then(() => {
        if (cancelled || !window.turnstile) return;
        widget.current = window.turnstile.render(el, {
          sitekey: SITE_KEY,
          appearance: "always",
          language: locale === "en" ? "en" : "ar",
          callback: (token: string) => {
            waiter.current?.(token);
            waiter.current = null;
          },
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, [challenge, el, locale]);

  const run = React.useCallback(async <T,>(send: (extra: GuardExtra) => Promise<T>): Promise<T> => {
    const id = await deviceIdentity();
    const extra: GuardExtra = { deviceId: id.deviceId, fingerprint: id.fingerprint || undefined };
    try {
      return await send(extra);
    } catch (e) {
      if (!(e instanceof OrderRefusal)) throw e;
      if (e.reason === "limit") {
        setLimit({ whatsapp: e.whatsapp });
        throw e;
      }
      if (e.reason !== "challenge" || !SITE_KEY) throw e;
      // Show the check, wait for the visitor to pass it (2 minutes max), then
      // resubmit the SAME payload once. A second refusal is final.
      setChallenge(true);
      const token = await new Promise<string | null>((resolve) => {
        waiter.current = resolve;
        setTimeout(() => resolve(null), 120_000);
      });
      if (!token) throw e;
      try {
        return await send({ ...extra, captchaToken: token });
      } finally {
        if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
      }
    }
  }, []);

  const ui = (
    <>
      {challenge && SITE_KEY ? (
        <div className="cf-challenge" role="group" aria-label={t.check} style={{ margin: "10px 0", textAlign: "center" }}>
          <p style={{ fontSize: 13, margin: "0 0 6px", opacity: 0.8 }}>{t.check}</p>
          <div ref={setEl} style={{ display: "inline-block" }} />
        </div>
      ) : null}
      {limit ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ys-limit-title"
          style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,.45)", display: "grid", placeItems: "center", padding: 16 }}
          onClick={() => setLimit(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: "#fff", color: "#111", borderRadius: 14, padding: 22, maxWidth: 380, width: "100%", textAlign: "center", boxShadow: "0 10px 40px rgba(0,0,0,.25)" }}
          >
            <h3 id="ys-limit-title" style={{ margin: "0 0 8px", fontSize: 18 }}>{t.limitTitle}</h3>
            <p style={{ margin: "0 0 16px", fontSize: 14, lineHeight: 1.6 }}>{t.limitBody}</p>
            {limit.whatsapp ? (
              <a
                href={`https://wa.me/${limit.whatsapp.replace(/\D/g, "")}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ display: "block", background: "#25D366", color: "#fff", borderRadius: 10, padding: "12px 14px", fontWeight: 700, textDecoration: "none", marginBottom: 8 }}
              >
                {t.whatsapp}
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => setLimit(null)}
              style={{ background: "transparent", border: 0, color: "#555", padding: 8, cursor: "pointer" }}
            >
              {t.close}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );

  return { run, ui };
}
