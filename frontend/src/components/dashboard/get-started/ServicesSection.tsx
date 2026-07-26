"use client";

import * as React from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { services } from "@/lib/dashboard/get-started";
import { Icon } from "@/components/shell/icons";

/**
 * The services we run in the chosen market.
 *
 * Revealed only once a market is picked — that is the point of the question
 * above it. A section that is always visible turns "Pick your market" into
 * decoration; appearing in response to the answer makes the choice feel like it
 * did something, which is the whole mechanic of the page.
 *
 * A CARD GRID, not a rail or an accordion. Six items, each with a name, one
 * sentence and its own call to action: a rail hides half of them behind a
 * scroll, and an accordion hides the taglines that do the selling. Six equal
 * cards is the layout that shows every option and every CTA at once, which is
 * what a "pick a direction" screen needs.
 */
export function ServicesSection({ marketName }: { marketName: string }) {
  const { locale, t } = useI18n();
  const list = React.useMemo(() => services(locale), [locale]);

  return (
    <section aria-labelledby="gs-services" className="cs-reveal">
      <header className="mb-4">
        <h2 id="gs-services" className="text-[19px] font-extrabold text-[var(--text-heading)]">
          {t("gs.servicesTitle")}{" "}
          <span className="text-[var(--brand)]">{marketName}</span>
        </h2>
        <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-[var(--text-muted)]">
          {t("gs.servicesSub")}
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {/*
          The CARD IS NOT THE LINK. It used to be, which forced the call to
          action to be a bare line of text — a real <button> or a second <a>
          inside an anchor is invalid markup that browsers repair by splitting
          the anchor, producing dead click targets.

          Making the card a plain container costs nothing and buys the thing
          that actually matters here: a solid, permanently visible button. The
          CTA is the point of this section, and a CTA that only announces itself
          on hover does not exist on a touch screen at all.
        */}
        {list.map((s) => (
          <div
            key={s.slug}
            className="flex flex-col rounded-[var(--radius-lg,14px)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 transition-colors duration-200 hover:border-[var(--brand)]/45"
          >
            <span
              className="grid h-10 w-10 place-items-center rounded-[var(--radius-md)] text-[var(--brand)]"
              style={{ background: "var(--brand-soft)" }}
            >
              <Icon name={s.icon} size={19} />
            </span>

            <h3 className="mt-3 text-[15px] font-extrabold text-[var(--text-heading)]">{s.name}</h3>
            <p className="mt-1.5 flex-1 text-[13px] leading-relaxed text-[var(--text-muted)]">
              {s.tagline}
            </p>

            {/* Full-width so all six buttons line up across the grid — the row
                of CTAs reads as one set of choices rather than six ragged
                links. `flex-1` on the tagline above is what pins them to a
                common baseline despite the taglines differing in length. */}
            <Link
              href={s.href}
              className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-md)] px-4 py-2.5 text-[13px] font-bold text-white shadow-[var(--shadow-brand)] outline-none transition-[filter] duration-200 hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              style={{ background: "var(--brand-grad)" }}
            >
              {s.cta}
              <span aria-hidden className="rtl:rotate-180">
                →
              </span>
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
