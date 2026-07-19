"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { MARKETING } from "@/lib/marketing/content";
import { Button } from "@/components/ui/Button";
import { Reveal } from "@/components/marketing/Reveal";
import { Faq } from "@/components/marketing/sections/Faq";
import { ArrowEndIcon } from "@/components/marketing/icons";

/**
 * Standalone /faq page. The accordion itself is the same `<Faq />` used on the
 * home page — one copy of the Q&A, so the two can never drift apart.
 */
export function FaqBody() {
  const { locale } = useI18n();
  const c = MARKETING[locale];
  const p = c.faqPage;

  return (
    <>
      <section aria-labelledby="faq-page-title" className="cs-spotlight">
        <div className="mk-container flex flex-col items-center gap-5 py-12 text-center lg:py-16">
          <Reveal>
            <p className="mk-kicker">{p.kicker}</p>
          </Reveal>
          <Reveal delay={80}>
            <h1 id="faq-page-title" className="mk-title max-w-3xl">
              {c.faq.title}
            </h1>
          </Reveal>
          <Reveal delay={160}>
            <p className="mk-sub max-w-2xl">{p.intro}</p>
          </Reveal>
        </div>
      </section>

      <Faq />

      <section aria-label={p.stillStuck} className="mk-section">
        <div className="mk-container flex flex-col items-center gap-4 text-center">
          <h2 className="mk-title">{p.stillStuck}</h2>
          <Link href="/contact">
            <Button variant="accent" size="lg">
              {p.contactUs}
              <ArrowEndIcon className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </section>
    </>
  );
}
