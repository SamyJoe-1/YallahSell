"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { ArrowSlider } from "@/components/ui/ArrowSlider";
import type { LandingTemplate } from "@/lib/api/landing";

/**
 * Step 3 — pick a template.
 *
 * The cover IS the choice. No caption, no body copy, no "best for" line below
 * it — a person picks a layout by looking at it, and text under a picture
 * nobody is going to read is worse than no text.
 *
 * Each preview is redrawn at the exact colours and structure of the real
 * template it stands for (`products-frontend/src/components/landing`,
 * verified against the live fixtures at `/lp/makeup-bag`, `/lp/flyer-deal`,
 * `/lp/oud-royal`), laid out on a FIXED 300×420 canvas and scaled as a whole
 * with a transform — so it reads as a screenshot, never as a responsive
 * component that reflows into a layout that does not exist at any real width.
 */

const CANVAS_W = 300;
const CANVAS_H = 420;

export const TEMPLATES: LandingTemplate[] = ["card", "flyer", "editorial", "minimal"];

export function TemplateGallery({
  value,
  onChange,
  thumbnail,
  title,
  compact = false,
}: {
  value: LandingTemplate | null;
  onChange: (t: LandingTemplate) => void;
  thumbnail?: string | null;
  title: string;
  /** Small fixed-size covers (cropped to the top of the page). */
  compact?: boolean;
}) {
  // Horizontal slider, ~5 covers per row on desktop, ~2.5 on a phone; a cover
  // is the REAL page's screenshot (`/lp-templates/<id>.jpg`), falling back to
  // the drawn sketch only if that file is missing.
  return (
    <ArrowSlider role="radiogroup" className="gap-2.5">
      {TEMPLATES.map((tpl) => (
        <Cover key={tpl} compact={compact} tpl={tpl} selected={value === tpl} onPick={() => onChange(tpl)} thumbnail={thumbnail} title={title} />
      ))}
    </ArrowSlider>
  );
}

function Cover({
  compact,
  tpl,
  selected,
  onPick,
  thumbnail,
  title,
}: {
  compact: boolean;
  tpl: LandingTemplate;
  selected: boolean;
  onPick: () => void;
  thumbnail?: string | null;
  title: string;
}) {
  const [missing, setMissing] = React.useState(false);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onPick}
      className={cn(
        "relative shrink-0 snap-start overflow-hidden rounded-[var(--radius-md)] border-2 transition-colors",
        compact ? "w-[104px]" : "w-[40%] sm:w-[calc(20%-0.5rem)] sm:min-w-[132px]",
        selected ? "border-primary-500" : "border-[var(--border)] hover:border-primary-300",
      )}
    >
      {missing ? (
        <Stage>
          <Preview template={tpl} thumbnail={thumbnail} title={title} />
        </Stage>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/lp-templates/${tpl}.png`}
          alt={tpl}
          draggable={false}
          loading="lazy"
          onError={() => setMissing(true)}
          className={cn("block w-full object-cover object-top", compact ? "aspect-[3/5]" : "aspect-[5/7]")}
        />
      )}
      {selected ? (
        <span className="absolute end-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-primary-500 text-white shadow">
          <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" aria-hidden>
            <path d="m4.5 10.5 3.5 3.5 7.5-8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      ) : null}
    </button>
  );
}

function Stage({ children }: { children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [scale, setScale] = React.useState(1);

  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setScale(el.clientWidth / CANVAS_W);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={ref} className="relative w-full overflow-hidden bg-black" style={{ height: CANVAS_H * scale }} aria-hidden>
      <div className="absolute start-0 top-0 origin-top-left" style={{ width: CANVAS_W, height: CANVAS_H, transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

function Preview({ template, thumbnail, title }: { template: LandingTemplate; thumbnail?: string | null; title: string }) {
  if (template === "flyer") return <FlyerPreview thumbnail={thumbnail} title={title} />;
  if (template === "editorial") return <EditorialPreview thumbnail={thumbnail} title={title} />;
  return <CardPreview thumbnail={thumbnail} title={title} />;
}

/** A real icon + its real Arabic label, not a placeholder bar. */
function TrustIcon({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-0.5 text-center">
      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-[#5fd0e8]" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {children}
      </svg>
      <span className="text-[6px] leading-tight text-white/60">{label}</span>
    </div>
  );
}

function Photo({ src, className }: { src?: string | null; className?: string }) {
  if (!src) return <div className={cn("bg-white/10", className)} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" draggable={false} className={cn("object-cover", className)} />;
}

/** `card` — verified against `/lp/makeup-bag`: near-black shell, blush photo
 *  card with an orange discount badge, swatch row, price row with a savings
 *  chip, a three-icon trust strip, and a sticky bottom buy bar. */
function CardPreview({ thumbnail, title }: { thumbnail?: string | null; title: string }) {
  return (
    <div className="flex h-full w-full flex-col bg-[#12151a] text-[9px] text-white" dir="rtl">
      <div className="flex items-center justify-end gap-1.5 px-3 py-2">
        <span className="line-clamp-1 text-[9px] font-semibold">متجر</span>
        <span className="grid h-5 w-5 place-items-center rounded-full bg-[#1c2732] text-[8px] font-bold text-[#5fd0e8]">ل</span>
      </div>

      <div className="relative mx-2.5 h-[150px] overflow-hidden rounded-xl bg-[#fbe9ee]">
        <Photo src={thumbnail} className="h-full w-full opacity-90" />
        <span className="absolute end-2 top-2 rounded-full bg-[#f0791e] px-2 py-0.5 text-[8px] font-bold text-white">٪٢٨-</span>
        <div className="absolute inset-x-0 bottom-1.5 flex justify-center gap-1">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="h-1 w-1 rounded-full" style={{ background: i === 3 ? "#5fd0e8" : "rgba(0,0,0,.25)" }} />
          ))}
        </div>
      </div>

      <div className="mt-2.5 flex justify-center gap-1.5 px-3">
        {["#3a3a3a", "#c9a63e", "#7a1f2b", "#f3c9d3"].map((c, i) => (
          <span
            key={i}
            className="h-6 w-6 rounded-full border-2"
            style={{ background: c, borderColor: i === 3 ? "#5fd0e8" : "transparent" }}
          />
        ))}
      </div>

      <p className="mt-2.5 line-clamp-1 px-3 text-center text-[10px] font-extrabold">{title}</p>

      <div className="mt-1.5 flex items-baseline justify-center gap-2 px-3">
        <span className="rounded-full bg-[#173327] px-1.5 py-0.5 text-[7px] font-semibold text-[#4fd18a]">توفير</span>
        <span className="text-[8px] text-white/40 line-through">٥٩٩</span>
        <span className="text-[13px] font-extrabold text-[#4fd18a]">٤٣٣</span>
      </div>

      <div className="mt-2.5 grid grid-cols-3 gap-1 border-t border-white/10 px-2 pt-2">
        <TrustIcon label="الدفع عند الاستلام">
          <path d="M3 8h14M3 8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8Zm6 3h2" />
        </TrustIcon>
        <TrustIcon label="إرجاع ١٤ يوم">
          <path d="M6 5 3 8l3 3M3 8h9a4 4 0 0 1 0 8h-2" />
        </TrustIcon>
        <TrustIcon label="شحن مجاني">
          <path d="M2 5h8v7H2V5Zm8 3h3l2 2v2h-5V8ZM4.5 15a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm9 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />
        </TrustIcon>
      </div>

      <div className="mt-auto flex items-center gap-2 bg-[#f0791e] px-3 py-2">
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-black/20 text-[8px]">N</span>
        <span className="flex-1 rounded-md bg-black/15 py-1.5 text-center text-[9px] font-bold">اطلب الآن</span>
      </div>
    </div>
  );
}

/** `flyer` — verified against `/lp/flyer-deal`: a deep maroon header banner,
 *  cream body with a rounded maroon price panel, a second maroon "why this"
 *  banner, then a cream checklist. Full-bleed, edge to edge, no card chrome. */
function FlyerPreview({ thumbnail, title }: { thumbnail?: string | null; title: string }) {
  return (
    <div className="flex h-full w-full flex-col bg-[#fbf1e0] text-[9px] text-[#3d1116]" dir="rtl">
      <div className="flex flex-col items-center gap-1 bg-[#7a1f2b] px-3 pb-3 pt-3 text-center text-white">
        <p className="text-[11px] font-extrabold">عرض اليوم فقط</p>
        <p className="line-clamp-1 text-[8px] text-white/85">{title}</p>
        <span className="mt-1 rounded-full bg-[#d9a63e] px-2.5 py-1 text-[8px] font-bold text-[#3d1116]">شحن مجاني</span>
      </div>

      <Photo src={thumbnail} className="h-[92px] w-full" />

      <div className="mx-6 -mt-2 flex flex-col items-center rounded-lg bg-[#7a1f2b] px-3 py-2 text-center text-white">
        <span className="text-[7px] text-white/60">بدلاً من</span>
        <span className="text-[8px] text-white/50 line-through">١٩٩</span>
        <span className="text-[14px] font-extrabold text-[#d9a63e]">٩٩</span>
      </div>

      <div className="mt-2 bg-[#7a1f2b] px-3 py-1.5 text-center text-[9px] font-extrabold text-white">لماذا هذا الطقم؟</div>

      <div className="flex flex-1 flex-col justify-center gap-1.5 px-4 py-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-1.5">
            <span className="grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full bg-[#d9a63e] text-[6px] font-bold text-[#3d1116]">✓</span>
            <span className="h-1.5 flex-1 rounded-full bg-[#3d1116]/15" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** `editorial` — verified against `/lp/oud-royal`: a single deep-green field
 *  end to end, a centred product photo, a small gold caps eyebrow, a large
 *  serif display title, a thin gold rule, size pills, and a dark sticky bar
 *  with a gold CTA. */
function EditorialPreview({ thumbnail, title }: { thumbnail?: string | null; title: string }) {
  return (
    <div className="flex h-full w-full flex-col items-center bg-[#0d2318] px-4 pt-6 text-center text-[#f2e6c9]" dir="rtl">
      <Photo src={thumbnail} className="h-[120px] w-[80px] rounded-sm opacity-95" />
      <span className="mt-4 h-px w-8 bg-[#c9a63e]" />
      <p className="mt-3 text-[7px] font-semibold tracking-[0.15em] text-[#c9a63e]">دار العنبر · مجموعة المؤسس</p>
      <p className="mt-2 line-clamp-2 text-[13px] font-semibold leading-snug">{title}</p>
      <span className="mt-3 h-px w-10 bg-[#c9a63e]" />

      <div className="mt-4 flex gap-3">
        {["١٠", "٣٠", "٦٠"].map((v, i) => (
          <span key={v} className={cn("text-[9px] font-bold", i === 1 ? "text-[#f2e6c9]" : "text-[#f2e6c9]/35")}>
            {v}
          </span>
        ))}
      </div>

      <div className="mt-auto flex w-full items-center justify-between border-t border-white/10 py-2.5">
        <span className="rounded-md bg-[#c9a63e] px-4 py-1.5 text-[8px] font-bold text-[#0d2318]">اطلب الآن</span>
        <span className="text-[11px] font-extrabold">٥٤٠</span>
      </div>
    </div>
  );
}
