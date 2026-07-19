"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { MARKETING } from "@/lib/marketing/content";
import { Reveal } from "@/components/marketing/Reveal";
import {
  NoCostIcon,
  TrendingIcon,
  InHouseIcon,
  PayoutIcon,
} from "@/components/marketing/icons";
import { cn } from "@/lib/cn";

/**
 * "Why ClickShare" as an asymmetric bento: the strongest claim gets a large
 * brand-gradient tile, the rest are glass tiles that light up under the
 * cursor. Just the heading and the tiles — the claims carry themselves, so
 * there's no kicker or lead paragraph restating them.
 */

/** Positional icons, in the same order as `whyUs.items`. */
const ICONS = [NoCostIcon, TrendingIcon, InHouseIcon, PayoutIcon];

/** Bento placement: tile 0 leads across two columns, tile 3 closes the row. */
const SPANS = ["lg:col-span-2", "", "", "lg:col-span-2"];

export function WhyUs() {
  const { locale } = useI18n();
  const w = MARKETING[locale].whyUs;

  return (
    <section aria-labelledby="whyus-title" className="mk-section bg-[var(--surface-sunken)]">
      <div className="mk-container">
        <Reveal>
          <h2 id="whyus-title" className="mk-title max-w-4xl">
            {w.title}
          </h2>
        </Reveal>

        <ul className="mt-8 grid auto-rows-fr gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {w.items.map((item, i) => (
            <Reveal as="li" key={item.title} delay={(i % 3) * 80} className={SPANS[i]}>
              <BentoTile
                Icon={ICONS[i] ?? NoCostIcon}
                lead={i === 0}
                title={item.title}
                body={item.body}
              />
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}

function BentoTile({
  Icon,
  lead,
  title,
  body,
}: {
  Icon: (props: { className?: string }) => React.ReactNode;
  lead: boolean;
  title: string;
  body: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);

  // Cursor-following spotlight — same technique as the dashboard sidebar.
  const onMove = React.useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
  }, []);

  return (
    <div
      ref={ref}
      onMouseMove={onMove}
      className={cn("mk-bento-tile h-full", lead && "mk-bento-lead justify-center")}
    >
      <span
        className={cn(
          "grid place-items-center rounded-[var(--radius-md)]",
          lead
            ? "h-12 w-12 bg-white/15 text-white"
            : "h-10 w-10 bg-[var(--brand-soft)] text-[var(--brand)]",
        )}
      >
        <Icon className={lead ? "h-6 w-6" : "h-5 w-5"} />
      </span>
      <h3
        className={cn(
          "font-display font-bold leading-snug",
          lead ? "text-2xl text-white sm:text-3xl" : "text-base text-[var(--text-heading)]",
        )}
      >
        {title}
      </h3>
      <p
        className={cn(
          "text-sm leading-relaxed",
          lead ? "max-w-md text-white/85" : "text-[var(--text-body)]",
        )}
      >
        {body}
      </p>
    </div>
  );
}
