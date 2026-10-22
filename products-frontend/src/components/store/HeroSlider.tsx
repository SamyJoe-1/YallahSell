"use client";

import * as React from "react";
import Link from "next/link";
import type { StoreSlide } from "@/lib/store";
import { ArrowIcon, ChevronIcon } from "./icons";

/**
 * The home hero. Native horizontal scroll-snap does the sliding (touch swipe
 * for free, no layout thrash); this island only adds autoplay, arrows and
 * dots. Autoplay pauses on hover/focus and when the visitor prefers reduced
 * motion. Slide 0 is the LCP image and is the only one fetched eagerly.
 */
export function HeroSlider({
  slides,
  dir,
  full = false,
}: {
  slides: StoreSlide[];
  dir: "rtl" | "ltr";
  /** 087 — edge to edge (the full-bleed themes) instead of inside the gutter. */
  full?: boolean;
}) {
  const track = React.useRef<HTMLDivElement | null>(null);
  const [index, setIndex] = React.useState(0);
  const paused = React.useRef(false);

  const go = React.useCallback(
    (i: number) => {
      const el = track.current;
      if (!el) return;
      const n = (i + slides.length) % slides.length;
      // In RTL, scrollLeft runs negative in every modern engine.
      el.scrollTo({ left: (dir === "rtl" ? -1 : 1) * n * el.clientWidth, behavior: "smooth" });
    },
    [slides.length, dir],
  );

  React.useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => setIndex(Math.round(Math.abs(el.scrollLeft) / Math.max(1, el.clientWidth)));
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  React.useEffect(() => {
    if (slides.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      if (!paused.current) go(index + 1);
    }, 6000);
    return () => window.clearInterval(id);
  }, [index, go, slides.length]);

  if (!slides.length) return null;

  return (
    <section
      className={full ? "st-hero st-hero-full" : "st-wrap st-hero"}
      onMouseEnter={() => (paused.current = true)}
      onMouseLeave={() => (paused.current = false)}
      onFocus={() => (paused.current = true)}
      onBlur={() => (paused.current = false)}
      aria-roledescription="carousel"
    >
      <div className="st-hero-track" ref={track}>
        {slides.map((s, i) => {
          const body = (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={s.image}
                alt={s.title ?? ""}
                className="st-hero-img"
                loading={i === 0 ? "eager" : "lazy"}
                fetchPriority={i === 0 ? "high" : undefined}
              />
              {s.title || s.subtitle || s.cta ? (
                <span className="st-hero-copy">
                  {s.eyebrow ? <span className="st-eyebrow">{s.eyebrow}</span> : null}
                  {s.title ? <span className="st-hero-title">{s.title}</span> : null}
                  {s.subtitle ? <span className="st-hero-sub">{s.subtitle}</span> : null}
                  {s.cta ? (
                    <span className="st-btn st-btn-dark">
                      {s.cta} <ArrowIcon size={18} />
                    </span>
                  ) : null}
                </span>
              ) : null}
            </>
          );
          return s.href ? (
            <Link key={i} href={s.href} className="st-hero-slide" aria-label={s.title ?? undefined}>
              {body}
            </Link>
          ) : (
            <div key={i} className="st-hero-slide">
              {body}
            </div>
          );
        })}
      </div>
      {slides.length > 1 ? (
        <>
          <button type="button" className="st-hero-nav st-hero-prev" onClick={() => go(index - 1)} aria-label="‹">
            <ChevronIcon size={20} />
          </button>
          <button type="button" className="st-hero-nav st-hero-next" onClick={() => go(index + 1)} aria-label="›">
            <ChevronIcon size={20} />
          </button>
          <div className="st-hero-dots">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={String(i + 1)}
                aria-current={i === index ? "true" : undefined}
                onClick={() => go(i)}
              />
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
