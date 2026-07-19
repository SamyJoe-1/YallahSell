"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { MARKETING } from "@/lib/marketing/content";
import { Button } from "@/components/ui/Button";
import { Reveal } from "@/components/marketing/Reveal";

/**
 * Closing conversion panel — the rounded-top band from the live site: title,
 * supporting line, single button, stacked vertically and centred. It sits
 * flush against the footer, which carries the amber top rule.
 */
export function CtaBanner() {
  const { locale } = useI18n();
  const cta = MARKETING[locale].cta;

  return (
    <section aria-labelledby="cta-title" className="mk-container pt-6">
      <Reveal>
        <div className="mk-cta-panel px-6 py-12 text-center sm:px-12">
          <h2
            id="cta-title"
            className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl [html[lang=ar]_&]:tracking-normal"
          >
            {cta.title}
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-white/85">
            {cta.body}
          </p>
          <div className="mt-7">
            <Link href="/register">
              <Button variant="accent" size="lg" className="font-bold">
                {cta.button}
              </Button>
            </Link>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
