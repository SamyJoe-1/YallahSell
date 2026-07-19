"use client";

import { useI18n } from "@/lib/i18n";
import { MARKETING, SITE } from "@/lib/marketing/content";
import { Reveal } from "@/components/marketing/Reveal";
import { MailIcon } from "@/components/marketing/icons";

/**
 * Shared shell for /privacy and /terms.
 *
 * The section headings are real and final; the clause bodies are NOT — they
 * are pending the owner's legal counsel, so each section renders the shared
 * `draftNotice` instead of invented legal text. Both routes stay `noindex`
 * and out of the sitemap until the real copy lands (see `app/sitemap.ts`).
 */
export function LegalBody({ kind }: { kind: "privacy" | "terms" }) {
  const { locale } = useI18n();
  const c = MARKETING[locale];
  const l = c.legal;

  const title = kind === "privacy" ? l.privacyTitle : l.termsTitle;
  const intro = kind === "privacy" ? l.privacyIntro : l.termsIntro;
  const sections = kind === "privacy" ? l.privacySections : l.termsSections;

  return (
    <>
      <section aria-labelledby="legal-title" className="cs-spotlight">
        <div className="mk-container flex flex-col items-start gap-5 py-12 lg:py-16">
          <Reveal delay={80}>
            <h1 id="legal-title" className="mk-title max-w-3xl">
              {title}
            </h1>
          </Reveal>
          <Reveal delay={160}>
            <p className="mk-sub max-w-2xl">{intro}</p>
          </Reveal>
        </div>
      </section>

      <section aria-label={title} className="mk-section">
        <div className="mk-container max-w-3xl">
          <ol className="flex flex-col gap-4">
            {sections.map((heading, i) => (
              <li key={heading}>
                <Reveal delay={Math.min(i, 6) * 50}>
                  <article className="mk-glass rounded-[var(--radius-lg)] p-6">
                    <h2 className="flex items-baseline gap-3 font-display text-base font-bold text-[var(--text-heading)]">
                      <span className="text-sm font-extrabold text-[var(--brand)]">
                        {i + 1}.
                      </span>
                      {heading}
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--text-faint)]">
                      {l.draftNotice}
                    </p>
                  </article>
                </Reveal>
              </li>
            ))}
          </ol>

          <Reveal delay={200}>
            <a
              href={`mailto:${SITE.email}`}
              className="mk-glass mt-6 flex items-center gap-4 rounded-[var(--radius-lg)] p-5 transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
                <MailIcon className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-bold uppercase tracking-wide text-[var(--text-faint)]">
                  {c.contactPage.emailLabel}
                </span>
                <span className="mt-0.5 block truncate font-display text-base font-bold text-[var(--text-heading)]">
                  {SITE.email}
                </span>
              </span>
            </a>
          </Reveal>
        </div>
      </section>
    </>
  );
}
