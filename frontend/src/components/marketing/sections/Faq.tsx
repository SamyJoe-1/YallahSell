"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { MARKETING } from "@/lib/marketing/content";
import { ChevronDownIcon } from "@/components/marketing/icons";
import { Reveal } from "@/components/marketing/Reveal";

/**
 * FAQ accordion. Native <details> cannot animate its height, so this is a
 * button + grid-rows panel (the pattern already used by the dashboard
 * sidebar) — smooth both ways, fully keyboard accessible, and the answers
 * stay in the DOM for crawlers.
 */
export function Faq() {
  const { locale } = useI18n();
  const f = MARKETING[locale].faq;
  const [openIndex, setOpenIndex] = React.useState<number | null>(0);

  return (
    <section aria-labelledby="faq-title" className="mk-section">
      <div className="mk-container max-w-3xl">
        <h2 id="faq-title" className="mk-title text-center">
          {f.title}
        </h2>

        <div className="mt-8 flex flex-col gap-3">
          {f.items.map((item, i) => {
            const open = openIndex === i;
            return (
              <Reveal key={item.q} delay={i * 60}>
                <div className="mk-glass overflow-hidden rounded-[var(--radius-lg)]">
                  <h3>
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={`faq-panel-${i}`}
                      id={`faq-trigger-${i}`}
                      onClick={() => setOpenIndex(open ? null : i)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-start font-display text-base font-bold text-[var(--text-heading)] transition-colors hover:bg-[var(--surface-sunken)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]"
                    >
                      {item.q}
                      <span
                        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)] transition-transform duration-300 ${
                          open ? "rotate-180" : ""
                        }`}
                      >
                        <ChevronDownIcon className="h-4 w-4" />
                      </span>
                    </button>
                  </h3>
                  <div
                    className="mk-acc-panel"
                    data-open={open}
                    id={`faq-panel-${i}`}
                    role="region"
                    aria-labelledby={`faq-trigger-${i}`}
                  >
                    <div>
                      <p className="px-5 pb-5 text-sm leading-relaxed text-[var(--text-body)]">
                        {item.a}
                      </p>
                    </div>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
