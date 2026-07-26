"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { advantages } from "@/lib/dashboard/get-started";

/**
 * Advantages — why us, not what we sell.
 *
 * The brief drew that line explicitly ("here we don't show services as
 * services, we just show advantages") and the content layer already respects
 * it: `whyUs` answers why you'd choose us, `services` answers what you'd buy.
 * Every string and every figure below comes from `lib/marketing/content.ts`
 * verbatim — the same claims already published on the public site. Nothing is
 * written here, because a number invented in a component is a number nobody
 * checked.
 *
 * TWO REGISTERS, ONE SECTION. The stats band is a claim you verify at a glance
 * (13 warehouses); the advantage cards are claims that need a sentence (no
 * upfront costs, and here's what that means). Rendering both as identical cards
 * would flatten that difference and bury the numbers, which are the fastest
 * thing on the page to believe.
 */
export function AdvantagesSection() {
  const { locale, t } = useI18n();
  const { title, items, stats } = React.useMemo(() => advantages(locale), [locale]);

  return (
    <section aria-labelledby="gs-advantages">
      <header className="mb-4">
        <p className="text-[11px] font-bold uppercase tracking-[.09em] text-[var(--brand)]">
          {t("gs.advantagesTitle")}
        </p>
        <h2
          id="gs-advantages"
          className="mt-1 max-w-3xl text-balance text-[19px] font-extrabold leading-snug text-[var(--text-heading)]"
        >
          {title}
        </h2>
      </header>

      {/* Stats band — one gradient surface, not four cards, so it reads as a
          single statement about the company rather than four unrelated tiles. */}
      <div
        className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-lg,14px)] shadow-[var(--shadow-brand)] sm:grid-cols-4"
        style={{ background: "var(--brand-grad)" }}
      >
        {stats.map((s) => (
          <div
            key={s.label}
            className="flex flex-col items-center gap-1 px-3 py-5 text-center text-white"
          >
            {/* dir="ltr" on the value: "+10K" and "24/7" are numerals with
                Latin punctuation, and the bidi algorithm reorders them into
                "‎K10+" when the page direction is RTL. */}
            <span dir="ltr" className="text-[26px] font-black leading-none tracking-tight">
              {s.value}
            </span>
            <span className="text-[12px] font-semibold leading-snug text-white/80">{s.label}</span>
          </div>
        ))}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {items.map((it) => (
          <div
            key={it.title}
            className="rounded-[var(--radius-lg,14px)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 transition-shadow hover:shadow-[var(--shadow-md)]"
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden
                className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-black text-[var(--brand)]"
                style={{ background: "var(--brand-soft)" }}
              >
                ✓
              </span>
              <div className="min-w-0">
                <h3 className="text-[14px] font-extrabold text-[var(--text-heading)]">{it.title}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-muted)]">
                  {it.body}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
