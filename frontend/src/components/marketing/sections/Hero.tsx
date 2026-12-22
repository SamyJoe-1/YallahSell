"use client";

import { HeroStrip } from "@/components/marketing/SideBanners";
import * as React from "react";
import Image from "next/image";
import { LocaleLink as Link } from "@/components/marketing/LocaleLink";
import { useI18n } from "@/lib/i18n-core";
import { SITE, GULF_COUNTRIES } from "@/lib/marketing/content";
import { useMarketing } from "@/lib/marketing/content-context";
import { GulfFlag } from "@/components/marketing/GulfFlag";
import {
  PlayIcon,
  ArrowEndIcon,
  VerifiedIcon,
  HeadsetChipIcon,
  UsersIcon,
} from "@/components/marketing/icons";
import { Button } from "@/components/ui/Button";
import { Reveal } from "@/components/marketing/Reveal";
import { SleighFlyby, SnowCap } from "@/components/festive/decor";
import { FESTIVE } from "@/lib/festive";
import { cn } from "@/lib/cn";

/**
 * Above-the-fold hero: headline + one-sentence summary, primary CTAs, the GCC
 * coverage strip, and the intro video — all visible before any scrolling.
 * The video is a facade (poster image blended into the brand gradient + play
 * button); the YouTube iframe is only created after the user clicks, so the
 * initial load ships zero third-party bytes.
 */
export function Hero() {
  const { locale } = useI18n();
  const c = useMarketing();
  const h = c.hero;
  const stats = c.stats.items;
  const [playing, setPlaying] = React.useState(false);

  return (
    <section aria-labelledby="hero-title" className="cs-spotlight">
      <HeroStrip locale={locale === "ar" ? "ar" : "en"} />
      {FESTIVE && <SleighFlyby />}
      <div className="mk-container grid items-center gap-10 py-10 lg:grid-cols-[1.1fr_1fr] lg:py-14">
        {/* Copy — min-w-0 so a wide child can never stretch the grid track */}
        <div className="flex min-w-0 flex-col items-start gap-5">
          <Reveal eager>
            <p className="mk-kicker">
              <VerifiedIcon className="h-3.5 w-3.5" />
              {h.badge}
            </p>
          </Reveal>
          <Reveal eager delay={80}>
            <h1
              id="hero-title"
              className="font-display text-[clamp(2.1rem,1.4rem+3.4vw,3.6rem)] font-extrabold leading-[1.1] tracking-tight text-[var(--text-heading)] [html[lang=ar]_&]:leading-[1.3] [html[lang=ar]_&]:tracking-normal"
            >
              {h.title}{" "}
              <span className="bg-[image:var(--accent-grad)] bg-clip-text text-transparent">
                {h.titleAccent}
              </span>
            </h1>
          </Reveal>
          <Reveal eager delay={160}>
            <p className="mk-sub">{h.subtitle}</p>
          </Reveal>
          {/* nowrap + smaller type below `sm` keeps both CTAs on one line on
              a phone; from `sm` up they return to full lg sizing. */}
          <Reveal eager delay={240} className="flex flex-nowrap items-center gap-2 sm:flex-wrap sm:gap-3">
            <Link href="/register" className="shrink-0">
              <Button
                variant="accent"
                size="lg"
                className={cn(
                  "h-11 px-4 text-[13px] font-bold sm:h-12 sm:px-7 sm:text-base",
                  FESTIVE && "fx-capped",
                )}
              >
                {h.ctaPrimary}
                <ArrowEndIcon className="h-4 w-4" />
              </Button>
            </Link>
            <a href="#services" className="shrink-0">
              <Button
                variant="outline"
                size="lg"
                className="h-11 px-4 text-[13px] sm:h-12 sm:px-7 sm:text-base"
              >
                {h.ctaSecondary}
              </Button>
            </a>
          </Reveal>

          {/*
            GCC coverage strip — always a single unbroken row. Six labelled
            chips don't fit a phone, so below `sm` the chips drop to flags
            only (the country name still reaches assistive tech through the
            flag's alt text).
          */}
          <Reveal eager delay={320}>
            <ul className="flex items-center gap-2">
              {GULF_COUNTRIES.map((country) => (
                <li key={country.code} className="mk-flag-chip" tabIndex={0}>
                  <GulfFlag
                    code={country.code}
                    label={country[locale]}
                    className="h-[27px] w-[39px] shrink-0 rounded-[6px] object-cover"
                  />
                  <span className="mk-flag-tip">
                    {locale === "ar" ? country.shortAr : country.shortEn}
                  </span>
                </li>
              ))}
            </ul>
          </Reveal>
        </div>

        {/* Video card */}
        <Reveal eager delay={200}>
          <figure className="relative">
            <div className="relative aspect-video overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-subtle)] shadow-xl">
              {playing ? (
                <iframe
                  className="absolute inset-0 h-full w-full"
                  src={`https://www.youtube-nocookie.com/embed/${SITE.youtubeVideoId}?autoplay=1&rel=0`}
                  title={h.videoTitle}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setPlaying(true)}
                  className="group absolute inset-0 grid place-items-center bg-[image:var(--brand-grad)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-accent-400)]"
                  aria-label={h.watchVideo}
                >
                  {/* next/image + priority: a real <img> in the SSR HTML with a
                      preload hint, so the LCP request starts at parse time
                      (a CSS background is only found after the stylesheet),
                      served as a right-sized WebP instead of the 300 KB JPEG. */}
                  <Image
                    src="/hero_thumb.jpg"
                    alt=""
                    fill
                    priority
                    fetchPriority="high"
                    sizes="(min-width: 1024px) 560px, calc(100vw - 40px)"
                    quality={60}
                    className="mk-hero-poster object-cover"
                  />
                  <span aria-hidden className="mk-hero-scrim" />
                  {/* Decorative rings */}
                  <span
                    aria-hidden
                    className="absolute -end-16 -top-16 h-56 w-56 rounded-full border border-white/15"
                  />
                  <span
                    aria-hidden
                    className="absolute -bottom-20 -start-10 h-64 w-64 rounded-full border border-white/10"
                  />
                  <span className="relative flex flex-col items-center gap-3">
                    <span className="mk-play-pulse grid h-16 w-16 place-items-center rounded-full bg-accent-400 text-primary-950 transition-transform duration-300 group-hover:scale-110">
                      <PlayIcon className="ms-1 h-7 w-7" />
                    </span>
                    {/*<span className="text-sm font-bold text-white drop-shadow">*/}
                    {/*  {h.watchVideo}*/}
                    {/*</span>*/}
                  </span>
                </button>
              )}
            </div>

            {FESTIVE && <SnowCap />}

            {/* Floating proof chips */}
            <figcaption className="sr-only">{h.videoTitle}</figcaption>
            {!playing && (
              <>
                <div
                  aria-hidden
                  className="mk-glass absolute -top-4 -start-3 hidden items-center gap-2 rounded-full px-3.5 py-2 sm:flex"
                >
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-success/15 text-success">
                    <HeadsetChipIcon className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-xs font-bold text-[var(--text-heading)]">
                    {stats[3].value} {stats[3].label}
                  </span>
                </div>
                <div
                  aria-hidden
                  className="mk-glass absolute -bottom-4 -end-3 hidden items-center gap-2 rounded-full px-3.5 py-2 sm:flex"
                >
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
                    <UsersIcon className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-sm font-extrabold text-[var(--brand)]">
                    {stats[0].value}
                  </span>
                  <span className="text-xs font-bold text-[var(--text-body)]">
                    {stats[0].label}
                  </span>
                </div>
              </>
            )}
          </figure>
        </Reveal>
      </div>
    </section>
  );
}
