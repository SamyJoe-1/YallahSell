"use client";

/**
 * Spotlight walkthrough of the merchant dashboard, started from the welcome
 * pop-up's "Take the guided setup".
 *
 * The page is dimmed + blurred by ONE veil whose clip-path has an even-odd
 * hole cut around the current target, so the target stays sharp and lit while
 * everything else is blurred. The hole, the glowing ring and the tooltip all
 * glide to the next target.
 *
 * Targets are found by `data-tour="…"` (sidebar entries use their nav key;
 * navbar has search / bell / profile / menu). Each step lists fallbacks in
 * order — on a phone the sidebar lives in the drawer, so sidebar steps point
 * at the menu button instead. A step with no visible target shows the tooltip
 * centred with no hole, so the tour never dead-ends.
 *
 * No requests; client-only (lazy, ssr:false).
 */

import "./tour.css";
import * as React from "react";
import { createPortal } from "react-dom";
import { useI18n, type MessageKey } from "@/lib/i18n";

interface Step {
  id: string;
  title: MessageKey;
  body: MessageKey;
  /** `data-tour` values, first visible wins. */
  targets: string[];
}

const STEPS: Step[] = [
  { id: "orders", title: "tour.orders.title", body: "tour.orders.body", targets: ["orders", "menu"] },
  { id: "products", title: "tour.products.title", body: "tour.products.body", targets: ["products", "menu"] },
  { id: "stores", title: "tour.stores.title", body: "tour.stores.body", targets: ["stores", "menu"] },
  { id: "wallet", title: "tour.wallet.title", body: "tour.wallet.body", targets: ["wallet", "menu"] },
  { id: "reports", title: "tour.reports.title", body: "tour.reports.body", targets: ["reports", "menu"] },
  { id: "search", title: "tour.search.title", body: "tour.search.body", targets: ["search", "search-mobile"] },
  { id: "bell", title: "tour.bell.title", body: "tour.bell.body", targets: ["bell"] },
  { id: "profile", title: "tour.profile.title", body: "tour.profile.body", targets: ["profile"] },
  { id: "start", title: "tour.start.title", body: "tour.start.body", targets: ["get-started", "menu"] },
];

const PAD = 6;
const GAP = 16;
const MARGIN = 12;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function visibleRect(el: Element): DOMRect | null {
  let r = el.getBoundingClientRect();
  // `display: contents` wrappers have no box of their own.
  if ((r.width === 0 || r.height === 0) && el.firstElementChild) r = el.firstElementChild.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return null;
  if (r.right <= 0 || r.bottom <= 0 || r.left >= window.innerWidth || r.top >= window.innerHeight) return null;
  return r;
}

function findTarget(step: Step): { el: Element; via: string } | null {
  for (const key of step.targets) {
    for (const el of document.querySelectorAll(`[data-tour="${key}"]`)) {
      if (visibleRect(el)) return { el, via: key };
    }
  }
  return null;
}

/** Full-screen rect with a rounded-rect hole (even-odd) — interpolates smoothly. */
function holePath(vw: number, vh: number, b: Box | null): string {
  const hole = b ?? { x: vw / 2, y: vh / 2, w: 0, h: 0 };
  const r = Math.min(12, hole.w / 2, hole.h / 2);
  const { x, y, w, h } = hole;
  return (
    `path(evenodd, "M0 0H${vw}V${vh}H0Z ` +
    `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}` +
    `A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}` +
    `V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z")`
  );
}

type Side = "left" | "right" | "top" | "bottom" | "center";

interface Layout {
  vw: number;
  vh: number;
  box: Box | null;
  via: string | null;
  tipX: number;
  tipY: number;
  side: Side;
  arrow: number;
}

function sameLayout(a: Layout | null, b: Layout): boolean {
  if (!a) return false;
  const bx = (p: Box | null, q: Box | null): boolean =>
    p === q || (!!p && !!q && Math.abs(p.x - q.x) < 0.5 && Math.abs(p.y - q.y) < 0.5 && Math.abs(p.w - q.w) < 0.5 && Math.abs(p.h - q.h) < 0.5);
  return a.vw === b.vw && a.vh === b.vh && a.via === b.via && a.side === b.side &&
    Math.abs(a.tipX - b.tipX) < 0.5 && Math.abs(a.tipY - b.tipY) < 0.5 && Math.abs(a.arrow - b.arrow) < 0.5 && bx(a.box, b.box);
}

function computeLayout(step: Step, tipW: number, tipH: number): Layout {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const found = findTarget(step);
  const r = found ? visibleRect(found.el) : null;
  if (!found || !r) {
    return { vw, vh, box: null, via: null, tipX: (vw - tipW) / 2, tipY: (vh - tipH) / 2, side: "center", arrow: 0 };
  }
  const box: Box = { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 };
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

  const spaceR = vw - (box.x + box.w);
  const spaceL = box.x;
  const spaceB = vh - (box.y + box.h);
  let side: Side;
  if (spaceR >= tipW + GAP + MARGIN) side = "right";
  else if (spaceL >= tipW + GAP + MARGIN) side = "left";
  else if (spaceB >= tipH + GAP + MARGIN) side = "bottom";
  else side = "top";

  let tipX: number;
  let tipY: number;
  let arrow: number;
  if (side === "right" || side === "left") {
    tipX = side === "right" ? box.x + box.w + GAP : box.x - GAP - tipW;
    tipY = clamp(cy - tipH / 2, MARGIN, vh - tipH - MARGIN);
    arrow = clamp(cy - tipY, 18, tipH - 18);
  } else {
    tipX = clamp(cx - tipW / 2, MARGIN, vw - tipW - MARGIN);
    tipY = side === "bottom" ? box.y + box.h + GAP : box.y - GAP - tipH;
    arrow = clamp(cx - tipX, 18, tipW - 18);
  }
  return { vw, vh, box, via: found.via, tipX, tipY, side, arrow };
}

export function GuidedTour({ onDone }: { onDone: () => void }): React.ReactElement {
  const { t } = useI18n();
  const [index, setIndex] = React.useState(0);
  const [layout, setLayout] = React.useState<Layout | null>(null);
  const tipRef = React.useRef<HTMLDivElement | null>(null);
  const step = STEPS[index];
  const last = index === STEPS.length - 1;

  const next = React.useCallback(() => {
    if (index >= STEPS.length - 1) onDone();
    else setIndex(index + 1);
  }, [index, onDone]);
  const back = React.useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  // Bring the target into view when the step changes (sidebar may scroll).
  React.useEffect(() => {
    findTarget(step)?.el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [step]);

  // Track the target every frame: it may move while the sidebar animates,
  // the page scrolls or the window resizes. One rect read per frame, and a
  // state update only when something actually moved.
  React.useEffect(() => {
    let raf = 0;
    let prev: Layout | null = null;
    const loop = (): void => {
      const tip = tipRef.current;
      const w = Math.min(320, window.innerWidth - MARGIN * 2);
      const h = tip?.offsetHeight ?? 190;
      const l = computeLayout(step, w, h);
      if (!sameLayout(prev, l)) {
        prev = l;
        setLayout(l);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [step]);

  React.useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onDone();
      else if (e.key === "ArrowRight" || e.key === "Enter") {
        e.preventDefault();
        if (document.documentElement.dir === "rtl" && e.key === "ArrowRight") back();
        else next();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (document.documentElement.dir === "rtl") next();
        else back();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey, true);
    };
  }, [next, back, onDone]);

  const tipW = layout ? Math.min(320, layout.vw - MARGIN * 2) : 320;
  const viaMenu = layout?.via === "menu" && step.targets[0] !== "menu";

  // Arrow: a rotated square on the edge facing the target.
  const arrowStyle: React.CSSProperties | undefined = layout && layout.side !== "center"
    ? layout.side === "right"
      ? { left: -7, top: layout.arrow - 7 }
      : layout.side === "left"
        ? { right: -7, top: layout.arrow - 7 }
        : layout.side === "bottom"
          ? { top: -7, left: layout.arrow - 7 }
          : { bottom: -7, left: layout.arrow - 7 }
    : undefined;

  return createPortal(
    <div className="fixed inset-0 z-[96]" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body">
      {/* Click shield: the page behind is not interactive during the tour. */}
      <div className="absolute inset-0" />
      {layout && (
        <div
          className="tour-veil pointer-events-none absolute inset-0"
          style={{ clipPath: holePath(layout.vw, layout.vh, layout.box) }}
        />
      )}
      {layout?.box && (
        <div
          className="tour-ring pointer-events-none absolute rounded-xl"
          style={{ left: layout.box.x, top: layout.box.y, width: layout.box.w, height: layout.box.h }}
        />
      )}

      <div
        ref={tipRef}
        className="tour-tip absolute rounded-2xl border border-[#5f94fb]/60 bg-[var(--surface-card)] p-4 shadow-[0_24px_60px_-12px_rgba(6,12,30,0.6)]"
        style={{
          width: tipW,
          left: layout?.tipX ?? -9999,
          top: layout?.tipY ?? -9999,
          visibility: layout ? "visible" : "hidden",
        }}
      >
        {arrowStyle && (
          <span
            aria-hidden
            className="tour-arrow absolute h-3.5 w-3.5 rotate-45 rounded-[3px] bg-[#5f94fb] shadow-[0_0_14px_2px_rgba(95,148,251,0.6)]"
            style={arrowStyle}
          />
        )}

        <div key={index} className="tour-body">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--brand)]">
              {t("tour.progress", { n: index + 1, total: STEPS.length })}
            </span>
            <div className="flex gap-1" aria-hidden>
              {STEPS.map((s, i) => (
                <span
                  key={s.id}
                  className="h-1.5 rounded-full transition-all duration-300"
                  style={{
                    width: i === index ? 14 : 6,
                    background: i <= index ? "var(--brand)" : "var(--border)",
                  }}
                />
              ))}
            </div>
          </div>
          <h3 id="tour-title" className="mt-2.5 text-[15px] font-bold text-[var(--text-heading)]">
            {t(step.title)}
          </h3>
          <p id="tour-body" className="mt-1 text-[13px] leading-relaxed text-[var(--text-muted)]">
            {t(step.body)}
            {viaMenu && <span className="mt-1 block font-medium text-[var(--brand)]">{t("tour.viaMenu")}</span>}
          </p>
        </div>

        <div className="mt-3.5 flex items-center gap-2">
          {!last && (
            <button
              type="button"
              onClick={onDone}
              className="rounded-lg px-1 py-1.5 text-[12.5px] font-medium text-[var(--text-muted)] outline-none hover:text-[var(--text-heading)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
            >
              {t("tour.skip")}
            </button>
          )}
          <div className="flex-1" />
          {index > 0 && (
            <button
              type="button"
              onClick={back}
              className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-[13px] font-semibold text-[var(--text-heading)] outline-none hover:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
            >
              {t("tour.back")}
            </button>
          )}
          <button
            type="button"
            autoFocus
            onClick={next}
            className="rounded-xl px-4 py-1.5 text-[13px] font-semibold text-white shadow-[0_8px_20px_-8px_rgba(37,99,255,0.7)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2"
            style={{ background: "var(--brand-grad)" }}
          >
            {last ? t("tour.finish") : t("tour.next")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
