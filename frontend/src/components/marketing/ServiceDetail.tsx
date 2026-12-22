"use client";

import { LocaleLink as Link } from "@/components/marketing/LocaleLink";
import { type ServiceSlug } from "@/lib/marketing/content";
import { useMarketing } from "@/lib/marketing/content-context";
import { SERVICE_ICONS, CheckIcon, ArrowEndIcon } from "@/components/marketing/icons";
import { Button } from "@/components/ui/Button";
import { Reveal } from "@/components/marketing/Reveal";

/** Detail page body for a single service (localized client-side like home). */
export function ServiceDetail({
  slug,
  children,
}: {
  slug: ServiceSlug;
  /** Server-rendered long-form copy, shown between the features and the CTA. */
  children?: React.ReactNode;
}) {
  const c = useMarketing();
  const page = c.servicePages[slug];
  const Icon = SERVICE_ICONS[slug];
  const others = c.services.cards.filter((card) => card.slug !== slug);

  return (
    <article>
      {/* Hero */}
      <header className="cs-spotlight">
        <div className="mk-container flex flex-col items-start gap-5 py-16 lg:py-20">
          <Reveal>
            <p className="mk-kicker">{c.servicePage.kicker}</p>
          </Reveal>
          <Reveal delay={60}>
            <span className="mk-card-icon !h-14 !w-14">
              <Icon className="h-7 w-7" />
            </span>
          </Reveal>
          <Reveal delay={120}>
            <h1 className="mk-title !text-[clamp(1.9rem,1.3rem+2.8vw,3rem)]">{page.headline}</h1>
          </Reveal>
          <Reveal delay={180}>
            <p className="mk-sub">{page.intro}</p>
          </Reveal>
          <Reveal delay={240}>
            <Link href="/register">
              <Button variant="accent" size="lg" className="font-bold">
                {c.servicePage.ctaButton}
                <ArrowEndIcon className="h-4 w-4" />
              </Button>
            </Link>
          </Reveal>
        </div>
      </header>

      {/* Features */}
      <section aria-label={page.name} className="mk-section pt-4">
        <div className="mk-container">
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {page.features.map((f, i) => (
              <Reveal as="li" key={f.title} delay={(i % 3) * 90}>
                <div className="mk-card h-full">
                  <span className="mk-card-icon !h-10 !w-10 rounded-full">
                    <CheckIcon className="h-5 w-5" />
                  </span>
                  <h2 className="font-display text-base font-bold text-[var(--text-heading)]">
                    {f.title}
                  </h2>
                  <p className="text-sm leading-relaxed text-[var(--text-body)]">{f.body}</p>
                </div>
              </Reveal>
            ))}
          </ul>
        </div>
      </section>

      {children}

      {/* CTA + cross-links */}
      <section aria-label={c.servicePage.ctaTitle} className="mk-section pt-0">
        <div className="mk-container">
          <Reveal>
            <div className="rounded-[var(--radius-xl)] bg-[image:var(--brand-grad)] px-6 py-12 text-center shadow-xl">
              <h2 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
                {c.servicePage.ctaTitle}
              </h2>
              <div className="mt-6">
                <Link href="/register">
                  <Button variant="accent" size="lg" className="font-bold">
                    {c.servicePage.ctaButton}
                  </Button>
                </Link>
              </div>
            </div>
          </Reveal>

          <nav aria-label={c.servicePage.otherServices} className="mt-14">
            <h2 className="font-display text-lg font-bold text-[var(--text-heading)]">
              {c.servicePage.otherServices}
            </h2>
            <ul className="mt-4 flex flex-wrap gap-2.5">
              {others.map((o) => {
                const OtherIcon = SERVICE_ICONS[o.slug];
                return (
                  <li key={o.slug}>
                    <Link
                      href={`/services/${o.slug}`}
                      className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2 text-sm font-semibold text-[var(--text-body)] shadow-xs transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                    >
                      <OtherIcon className="h-4 w-4" />
                      {o.name}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </section>
    </article>
  );
}
