"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { MARKETING } from "@/lib/marketing/content";
import { Button } from "@/components/ui/Button";
import { Reveal } from "@/components/marketing/Reveal";
import { StatsBand } from "@/components/marketing/sections/StatsBand";
import {
  ArrowEndIcon,
  InHouseIcon,
  TrendingIcon,
  GlobeIcon,
  UsersIcon,
} from "@/components/marketing/icons";

/** Icons pair positionally with `aboutPage.values` (same order, both locales). */
const VALUE_ICONS = [InHouseIcon, TrendingIcon, GlobeIcon, UsersIcon];

export function AboutBody() {
  const { locale } = useI18n();
  const c = MARKETING[locale];
  const a = c.aboutPage;

  return (
    <>
      <section aria-labelledby="about-title" className="cs-spotlight">
        <div className="mk-container flex flex-col items-start gap-5 py-12 lg:py-16">
          <Reveal>
            <p className="mk-kicker">{a.kicker}</p>
          </Reveal>
          <Reveal delay={80}>
            <h1 id="about-title" className="mk-title max-w-3xl">
              {a.title}
            </h1>
          </Reveal>
          <Reveal delay={160}>
            <p className="mk-sub max-w-2xl">{a.intro}</p>
          </Reveal>
        </div>
      </section>

      {/* Mission / vision — two glass panels */}
      <section aria-label={a.missionTitle} className="mk-section">
        <div className="mk-container grid gap-5 md:grid-cols-2">
          {[
            { title: a.missionTitle, body: a.missionBody },
            { title: a.visionTitle, body: a.visionBody },
          ].map((panel, i) => (
            <Reveal key={panel.title} delay={i * 80}>
              <article className="mk-glass h-full rounded-[var(--radius-lg)] p-6">
                <h2 className="font-display text-xl font-bold text-[var(--text-heading)]">
                  {panel.title}
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[var(--text-body)]">
                  {panel.body}
                </p>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Values */}
      <section aria-labelledby="values-title" className="mk-section">
        <div className="mk-container">
          <h2 id="values-title" className="mk-title text-center">
            {a.valuesTitle}
          </h2>
          <ul className="mt-8 grid gap-5 sm:grid-cols-2">
            {a.values.map((value, i) => {
              const Icon = VALUE_ICONS[i] ?? InHouseIcon;
              return (
                <li key={value.title}>
                  <Reveal delay={i * 60}>
                    <article className="mk-glass h-full rounded-[var(--radius-lg)] p-6">
                      <span className="grid h-11 w-11 place-items-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
                        <Icon className="h-5 w-5" />
                      </span>
                      <h3 className="mt-4 font-display text-base font-bold text-[var(--text-heading)]">
                        {value.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[var(--text-body)]">
                        {value.body}
                      </p>
                    </article>
                  </Reveal>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <StatsBand />

      <section aria-label={c.cta.title} className="mk-section">
        <div className="mk-container flex flex-col items-center gap-4 text-center">
          <h2 className="mk-title">{c.cta.title}</h2>
          <p className="mk-sub max-w-xl">{c.cta.body}</p>
          <Link href="/register">
            <Button variant="accent" size="lg">
              {c.cta.button}
              <ArrowEndIcon className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </section>
    </>
  );
}
