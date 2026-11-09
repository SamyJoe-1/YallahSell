"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import type { MessageKey } from "@/lib/i18n";
import type { LandingTemplate } from "@/lib/api/landing";
import { ArrowSlider } from "@/components/ui/ArrowSlider";
import { TEMPLATES } from "@/components/landing/TemplateGallery";
import { PREVIEW_ORIGIN, composePreview, type PreviewInput } from "./LandingPreviewDialog";

const COVER_W = 116;
const COVER_H = 156;
const FRAME_W = 390;

/**
 * Template covers that are the REAL page: each one frames the storefront's own
 * `/lp/preview` and is fed THIS product (its photos, title, price, colours)
 * rendered in that layout — scaled down, not re-drawn. Switching the colour
 * theme or editing the title updates every cover.
 *
 * A cover mounts its frame only once it scrolls into view, so the pages do
 * not all load at once.
 */
export function LiveTemplateGallery({
  t,
  value,
  onChange,
  input,
}: {
  t: (k: MessageKey) => string;
  value: LandingTemplate;
  onChange: (tpl: LandingTemplate) => void;
  input: PreviewInput;
}) {
  return (
    <ArrowSlider role="radiogroup" label={t("lp.step.template")} className="gap-2.5">
      {TEMPLATES.map((tpl) => (
        <LiveCover key={tpl} tpl={tpl} selected={value === tpl} onPick={() => onChange(tpl)} input={input} t={t} />
      ))}
    </ArrowSlider>
  );
}

function LiveCover({
  tpl,
  selected,
  onPick,
  input,
  t,
}: {
  tpl: LandingTemplate;
  selected: boolean;
  onPick: () => void;
  input: PreviewInput;
  t: (k: MessageKey) => string;
}) {
  const box = React.useRef<HTMLButtonElement | null>(null);
  const frame = React.useRef<HTMLIFrameElement | null>(null);
  const ready = React.useRef(false);
  const [visible, setVisible] = React.useState(false);

  const fh = Math.round((FRAME_W * COVER_H) / COVER_W);
  const scale = COVER_W / FRAME_W;

  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "120px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const docRef = React.useRef<Record<string, unknown>>({});
  docRef.current = composePreview({ ...input, template: tpl });

  const post = React.useCallback((): void => {
    const w = frame.current?.contentWindow;
    if (w && ready.current) w.postMessage({ type: "lp-preview", page: docRef.current }, PREVIEW_ORIGIN);
  }, []);

  React.useEffect(() => {
    if (!visible) return;
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== PREVIEW_ORIGIN || e.source !== frame.current?.contentWindow) return;
      if ((e.data as { type?: string } | null)?.type === "lp-preview-ready") {
        ready.current = true;
        post();
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [visible, post]);

  // Debounced re-post: typing a title must not re-render every frame per key.
  React.useEffect(() => {
    const id = setTimeout(post, 400);
    return () => clearTimeout(id);
  }, [input, post]);

  return (
    <button
      ref={box}
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={t(`lp.tpl.${tpl}` as MessageKey)}
      onClick={onPick}
      className={cn(
        "group relative shrink-0 snap-start overflow-hidden rounded-[var(--radius-md)] border-2 bg-[var(--surface-muted)] text-start transition-colors",
        selected ? "border-primary-500" : "border-[var(--border)] hover:border-primary-300",
      )}
      style={{ width: COVER_W + 4, height: COVER_H + 4 }}
    >
      {visible ? (
        <iframe
          ref={frame}
          title={tpl}
          src={`${PREVIEW_ORIGIN}/lp/preview`}
          tabIndex={-1}
          aria-hidden
          loading="lazy"
          className="pointer-events-none absolute start-0 top-0 origin-top-left border-0 bg-white"
          style={{ width: FRAME_W, height: fh, transform: `scale(${scale})` }}
        />
      ) : null}
      <span className="absolute inset-x-0 bottom-0 truncate bg-black/65 px-1 py-0.5 text-center text-[10px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
        {t(`lp.tpl.${tpl}` as MessageKey)}
      </span>
      {selected ? (
        <span className="absolute end-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-primary-500 text-white shadow">
          <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" aria-hidden>
            <path d="m4.5 10.5 3.5 3.5 7.5-8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      ) : null}
    </button>
  );
}
