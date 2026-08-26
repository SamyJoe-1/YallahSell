"use client";

import { LocaleLink as Link } from "@/components/marketing/LocaleLink";
import { useMarketing } from "@/lib/marketing/content-context";
import { SERVICE_ICONS, CheckIcon, ArrowEndIcon } from "@/components/marketing/icons";
import { Button } from "@/components/ui/Button";
import { Reveal } from "@/components/marketing/Reveal";

/**
 * `/services` hub body — the topical landing page for the three service brands.
 *
 * Structured answer-first on purpose: the intro is a self-contained definition
 * of what the company does, the steps are a numbered process, and the coverage
 * paragraph names every market explicitly. Those are the three shapes AI search
 * engines extract as standalone passages, and they are also just the clearest
 * way to explain an operation to a human who landed here cold.
 */
export function ServicesHub() {
  const c = useMarketing();
  const s = c.servicesPage;

  return (
    <article>
      <header className="cs-spotlight">
        <div className="mk-container flex flex-col items-start gap-5 py-16 lg:py-20">
          <Reveal>
            <p className="mk-kicker">{s.kicker}</p>
          </Reveal>
          <Reveal delay={60}>
            <h1 className="mk-title max-w-3xl">{s.title}</h1>
          </Reveal>
          <Reveal delay={120}>
            <p className="mk-sub max-w-3xl">{s.intro}</p>
          </Reveal>
          <Reveal delay={180}>
            <Link href="/register">
              <Button variant="accent" size="lg" className="font-bold">
                {c.hero.ctaPrimary}
                <ArrowEndIcon className="h-4 w-4" />
              </Button>
            </Link>
          </Reveal>
        </div>
      </header>

      {/* The three service brands. Each card carries its own H2 so the page
          has a real outline rather than one H1 over a wall of divs. */}
      <section aria-labelledby="services-list-title" className="mk-section pt-4">
        <div className="mk-container">
          <h2 id="services-list-title" className="sr-only">
            {c.services.title}
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {c.services.cards.map((card, i) => {
              const Icon = SERVICE_ICONS[card.slug];
              return (
                <Reveal as="li" key={card.slug} delay={(i % 3) * 90}>
                  <div className="mk-card h-full">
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
                      {c.services.learnMore}
                      <ArrowEndIcon className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Reveal>
              );
            })}
          </ul>
        </div>
      </section>

      {/* How it works — an ordered list, not styled divs: the numbering is the
          content here, and `<ol>` is what carries it to a screen reader and to
          anything parsing the page without CSS. */}
      <section aria-labelledby="how-title" className="mk-section">
        <div className="mk-container">
          <Reveal>
            <h2 id="how-title" className="mk-title">
              {s.howTitle}
            </h2>
          </Reveal>
          <ol className="mt-8 grid gap-5 lg:grid-cols-3">
            {s.howSteps.map((step, i) => (
              <Reveal as="li" key={step.title} delay={i * 90}>
                <div className="mk-card h-full">
                  <span className="mk-card-icon !h-10 !w-10 rounded-full font-display font-bold">
                    {i + 1}
                  </span>
                  <h3 className="font-display text-base font-bold text-[var(--text-heading)]">
                    {step.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[var(--text-body)]">{step.body}</p>
                </div>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="coverage-title" className="mk-section pt-0">
        <div className="mk-container">
          <Reveal>
            <div className="mk-card">
              <span className="mk-card-icon !h-10 !w-10 rounded-full">
                <CheckIcon className="h-5 w-5" />
              </span>
              <h2 id="coverage-title" className="font-display text-lg font-bold text-[var(--text-heading)]">
                {s.coverageTitle}
              </h2>
              <p className="max-w-3xl text-sm leading-relaxed text-[var(--text-body)]">
                {s.coverageBody}
              </p>
            </div>
          </Reveal>
        </div>
      </section>

      <section aria-labelledby="services-cta-title" className="mk-section pt-0">
        <div className="mk-container flex flex-col items-start gap-4">
          <Reveal>
            <h2 id="services-cta-title" className="mk-title">
              {s.ctaTitle}
            </h2>
          </Reveal>
          <Reveal delay={60}>
            <p className="mk-sub max-w-2xl">{s.ctaBody}</p>
          </Reveal>
          <Reveal delay={120}>
            <Link href="/contact">
              <Button variant="accent" size="lg" className="font-bold">
                {s.ctaButton}
                <ArrowEndIcon className="h-4 w-4" />
              </Button>
            </Link>
          </Reveal>
        </div>
      </section>
    </article>
  );
}
