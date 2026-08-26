"use client";

import { LocaleLink as Link } from "@/components/marketing/LocaleLink";
import { useMarketing } from "@/lib/marketing/content-context";
import { HOME_SERVICE_ICONS, ArrowEndIcon } from "@/components/marketing/icons";
import { Reveal } from "@/components/marketing/Reveal";

/**
 * Three-card home-page teaser (Dropshipping, YallahShip, YallahCare — see
 * `HomeServiceCard`). The full six-service breakdown lives at `/services`.
 */
export function ServicesGrid() {
  const s = useMarketing().homeServices;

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
            const Icon = HOME_SERVICE_ICONS[card.id];
            return (
              <Reveal as="li" key={card.id} delay={(i % 3) * 90}>
                <article className="mk-card h-full">
                  <div className="flex items-center gap-3">
                    <span className="mk-card-icon">
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="font-display text-base font-bold leading-snug text-[var(--text-heading)]">
                      <Link
                        href={card.href}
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
