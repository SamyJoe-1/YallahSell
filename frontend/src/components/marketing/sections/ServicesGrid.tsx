"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { MARKETING } from "@/lib/marketing/content";
import { SERVICE_ICONS, ArrowEndIcon } from "@/components/marketing/icons";
import { Reveal } from "@/components/marketing/Reveal";

/**
 * Six service cards. Compact by design: icon and title share the first row so
 * the description sits directly beneath, keeping all six in view without a
 * long scroll. Each card links to its dedicated page via a stretched link.
 */
export function ServicesGrid() {
  const { locale } = useI18n();
  const s = MARKETING[locale].services;

  return (
    <section id="services" aria-labelledby="services-title" className="mk-section">
      <div className="mk-container">
        <div className="flex flex-col items-center gap-3 text-center">
          <Reveal>
            <h2 id="services-title" className="mk-title">
              {s.title}
            </h2>
          </Reveal>
        </div>

        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {s.cards.map((card, i) => {
            const Icon = SERVICE_ICONS[card.slug];
            return (
              <Reveal as="li" key={card.slug} delay={(i % 3) * 90}>
                <article className="mk-card h-full">
                  <div className="flex items-center gap-3">
                    <span className="mk-card-icon">
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="font-display text-base font-bold leading-snug text-[var(--text-heading)]">
                      <Link
                        href={`/services/${card.slug}`}
                        className="mk-stretch rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                      >
                        {card.name}
                      </Link>
                    </h3>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[var(--text-body)]">
                    {card.tagline}
                  </p>
                  <span className="mk-card-cta">
                    {card.cta}
                    <ArrowEndIcon className="h-3.5 w-3.5" />
                  </span>
                </article>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
