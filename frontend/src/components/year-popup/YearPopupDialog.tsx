"use client";

/**
 * "Check the products of the year": the holiday campaign pop-up. Its own lazy
 * chunk with its CSS; YearPopup.tsx decides when it opens.
 *
 * Unlike the first-run welcome it is always easy to leave: the X, Escape, a
 * click outside, or "Maybe later".
 */

import "./year-popup.css";
import * as React from "react";
import { createPortal } from "react-dom";
import { YearCountdown } from "@/components/festive/YearCountdown";
import { useFestiveMotion } from "@/components/festive/motion";
import type { Locale } from "@/lib/i18n-core";
import { runFireworks } from "./fireworks";
import { PineCorner, Scene, StageSnow } from "./Scene";

const PRODUCTS_URL = process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";

interface Copy {
  /** Before the gold label. */
  title: string;
  label: string;
  text: (nextYear: number) => string;
  perks: [string, string, string];
  cta: string;
  later: string;
  close: string;
}

const COPY: Record<Locale, Copy> = {
  en: {
    title: "Check the",
    label: "products of the year",
    text: (y) => `Our top-selling picks, all in one place. Choose your next winner and start ${y} strong.`,
    perks: ["Top sellers", "Zero inventory", "Cash on delivery"],
    cta: "See the products",
    later: "Maybe later",
    close: "Close",
  },
  ar: {
    title: "اكتشف",
    label: "منتجات السنة",
    text: (y) => `المنتجات الأكثر مبيعاً لدينا في مكان واحد. اختر منتجك الرابح القادم وابدأ ${y} بقوة.`,
    perks: ["الأكثر مبيعاً", "بدون مخزون", "الدفع عند الاستلام"],
    cta: "شاهد المنتجات",
    later: "لاحقاً",
    close: "إغلاق",
  },
};

/** Trophy, open box, banknote. */
const PERK_ICONS = [
  "M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H4.500c0 3 1.5 4.5 3.8 4.700M16 6h3.500c0 3-1.5 4.5-3.8 4.700M12 13v4M8.5 20h7M10 17h4v3h-4z",
  "M4 9l8-4 8 4v8l-8 4-8-4V9ZM4 9l8 4 8-4M12 13v8",
  "M3 7h18v10H3zM12 14.500a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6 10v.01M18 14v.01",
];

export default function YearPopupDialog({
  locale,
  newTab,
  onClose,
}: {
  locale: Locale;
  newTab: boolean;
  onClose: () => void;
}) {
  const copy = COPY[locale];
  const { moving } = useFestiveMotion();
  const cardRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const titleId = React.useId();
  const textId = React.useId();

  // Runs into January: the products are of the year that is ending or just ended.
  const now = new Date();
  const nextYear = now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear();
  const href = `${PRODUCTS_URL}${locale === "ar" ? "/ar" : ""}/all-products?badge=top_selling`;

  const closeRef = React.useRef(onClose);
  React.useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  React.useEffect(() => {
    const card = cardRef.current;
    const { style } = document.body;
    const before = { overflow: style.overflow, paddingRight: style.paddingRight };
    const returnTo = document.activeElement;
    // Keep the page from jumping sideways when its scrollbar goes away.
    const bar = window.innerWidth - document.documentElement.clientWidth;
    style.overflow = "hidden";
    if (bar > 0) style.paddingRight = `${bar}px`;
    // The card, not a button: an unexpected dialog must not catch a stray Enter.
    card?.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab" || !card) return;
      const items = card.querySelectorAll<HTMLElement>("a[href], button");
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === card)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      style.overflow = before.overflow;
      style.paddingRight = before.paddingRight;
      if (returnTo instanceof HTMLElement) returnTo.focus({ preventScroll: true });
    };
  }, []);

  React.useEffect(() => {
    if (moving && canvasRef.current) return runFireworks(canvasRef.current);
  }, [moving]);

  return createPortal(
    <div
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="yp-backdrop fixed inset-0 z-[95] flex overflow-y-auto bg-[rgba(4,9,28,0.68)] p-3 backdrop-blur-[6px] sm:p-4"
      style={{ paddingInlineStart: "max(0.75rem, var(--cs-shell-inset, 0px))" }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
        tabIndex={-1}
        className="yp-card relative m-auto w-full max-w-[560px] overflow-hidden rounded-[22px] border border-[var(--border)] bg-[var(--surface-card)] shadow-[0_40px_120px_-20px_rgba(5,13,51,0.75)] outline-none sm:rounded-[28px]"
      >
        <div className="yp-stage relative h-[186px] overflow-hidden sm:h-[262px]">
          <div className="absolute left-1/2 top-[48%] h-0 w-0">
            <div className="yp-rays pointer-events-none absolute -left-[320px] -top-[320px] h-[640px] w-[640px]" />
            <div className="yp-glow pointer-events-none absolute -left-[130px] -top-[130px] h-[260px] w-[260px] rounded-full sm:-left-[180px] sm:-top-[180px] sm:h-[360px] sm:w-[360px]" />
          </div>
          <StageSnow />
          <Scene year={nextYear - 1} />
          <PineCorner />
          <PineCorner flip />
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={copy.close}
          className="absolute end-3 top-3 z-[2] grid h-10 w-10 place-items-center rounded-full bg-[rgba(5,13,51,0.6)] text-white outline-none backdrop-blur-sm transition-colors hover:bg-[rgba(5,13,51,0.9)] focus-visible:ring-2 focus-visible:ring-white"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>

        <div className="relative -mt-px bg-[var(--surface-card)] px-4 pb-4 pt-1 text-center sm:px-9 sm:pb-6 sm:pt-2">
          <div className="yp-rise min-h-7" style={{ animationDelay: "0.55s" }}>
            <YearCountdown locale={locale} className="inline-block rounded-full bg-[var(--brand-soft)] px-3" />
          </div>
          <h2
            id={titleId}
            className="yp-rise mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[clamp(20px,6.2vw,23px)] font-extrabold leading-tight text-[var(--text-heading)] sm:mt-3 sm:text-[30px]"
            style={{ animationDelay: "0.65s" }}
          >
            {copy.title} <span className="yp-label">{copy.label}</span>
          </h2>
          <p
            id={textId}
            className="yp-rise mx-auto mt-3 max-w-[420px] text-[13px] leading-relaxed text-[var(--text-muted)] sm:mt-4 sm:text-[15px]"
            style={{ animationDelay: "0.75s" }}
          >
            {copy.text(nextYear)}
          </p>

          <ul className="yp-rise mt-3 flex items-start justify-center gap-3 sm:mt-5 sm:gap-7" style={{ animationDelay: "0.85s" }}>
            {copy.perks.map((perk, i) => (
              <li key={perk} className="flex flex-1 flex-col items-center gap-1.5 text-[11.5px] font-semibold leading-tight text-[var(--text-heading)] sm:flex-none sm:flex-row sm:gap-2 sm:text-[13px]">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 text-[var(--brand)]">
                  <path d={PERK_ICONS[i]} />
                </svg>
                {perk}
              </li>
            ))}
          </ul>

          <a
            href={href}
            onClick={onClose}
            {...(newTab ? { target: "_blank", rel: "noopener" } : {})}
            className="yp-cta yp-rise mt-4 flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3 text-[15px] font-bold shadow-[0_14px_30px_-12px_rgba(250,156,27,0.8)] outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 sm:mt-5 sm:py-3.5 sm:text-base"
            style={{ animationDelay: "0.95s" }}
          >
            {copy.cta}
          </a>
          <button
            type="button"
            onClick={onClose}
            className="yp-rise mt-1.5 w-full rounded-xl py-2 text-[13px] font-medium text-[var(--text-muted)] outline-none transition-colors hover:text-[var(--text-heading)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
            style={{ animationDelay: "1.05s" }}
          >
            {copy.later}
          </button>
        </div>
      </div>
      <canvas ref={canvasRef} aria-hidden className="pointer-events-none fixed inset-0 z-[1] h-full w-full" />
    </div>,
    document.body,
  );
}
