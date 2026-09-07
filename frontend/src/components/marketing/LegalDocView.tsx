"use client";

import * as React from "react";
import type { LegalBlock, LegalDoc, LegalDocKey } from "@/lib/marketing/content";
import { SITE } from "@/lib/marketing/content";
import { useMarketing } from "@/lib/marketing/content-context";
import { Reveal } from "@/components/marketing/Reveal";
import { MailIcon } from "@/components/marketing/icons";

/**
 * The legal documents — Privacy Policy, Terms & Conditions, Return & Refund
 * Policy — rendered from the structured `legal.docs` content.
 *
 * `LegalDocContent` is the pure body (meta + preamble + numbered sections) and
 * takes its data as props with NO hooks, so the same markup renders both here
 * and inside the scroll-gated consent modal on `/register` (which sits outside
 * the marketing `LocaleProvider` and must stay English-only). `LegalDocView`
 * is the public-page wrapper: it pulls the active locale's copy from context
 * and adds the hero band and the contact card.
 */

export interface LegalLabels {
  effectiveLabel: string;
  appliesToLabel: string;
  contactLabel: string;
}

function Blocks({ blocks }: { blocks: LegalBlock[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.type) {
          case "p":
            return (
              <p key={i} className="text-sm leading-relaxed text-[var(--text-faint)]">
                {b.text}
              </p>
            );
          case "subheading":
            return (
              <h3
                key={i}
                className="mt-2 font-display text-sm font-bold text-[var(--text-heading)]"
              >
                {b.text}
              </h3>
            );
          case "ul":
            return (
              <ul
                key={i}
                className="list-disc space-y-1 ps-5 text-sm leading-relaxed text-[var(--text-faint)] marker:text-[var(--brand)]"
              >
                {b.items.map((it, j) => (
                  <li key={j}>{it}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol
                key={i}
                className="list-decimal space-y-1 ps-5 text-sm leading-relaxed text-[var(--text-faint)] marker:text-[var(--brand)]"
              >
                {b.items.map((it, j) => (
                  <li key={j}>{it}</li>
                ))}
              </ol>
            );
          case "code":
            return (
              <pre
                key={i}
                className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-4 text-xs leading-relaxed text-[var(--text-heading)]"
              >
                <code>{b.text}</code>
              </pre>
            );
          case "quote":
            return (
              <blockquote
                key={i}
                className="border-s-2 border-[var(--brand)] ps-4 text-sm leading-relaxed text-[var(--text-body)] italic"
              >
                {b.text}
              </blockquote>
            );
          case "table":
            return (
              <div key={i} className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr>
                      {b.head.map((h, j) => (
                        <th
                          key={j}
                          className="border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-start font-semibold text-[var(--text-heading)]"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((row, j) => (
                      <tr key={j}>
                        {row.map((cell, k) => (
                          <td
                            key={k}
                            className="border border-[var(--border)] px-3 py-2 align-top leading-relaxed text-[var(--text-faint)]"
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          default:
            return null;
        }
      })}
    </>
  );
}

function RevealMaybe({
  animate,
  delay,
  children,
}: {
  animate: boolean;
  delay: number;
  children: React.ReactNode;
}) {
  if (!animate) return <>{children}</>;
  return <Reveal delay={delay}>{children}</Reveal>;
}

export function LegalDocContent({
  doc,
  labels,
  animate = true,
}: {
  doc: LegalDoc;
  labels: LegalLabels;
  /** Scroll-reveal on the page; off inside the modal. */
  animate?: boolean;
}) {
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-muted)] p-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs font-bold uppercase tracking-wide text-[var(--text-faint)]">
            {labels.effectiveLabel}
          </dt>
          <dd className="mt-0.5 font-medium text-[var(--text-heading)]">{doc.effective}</dd>
        </div>
        <div>
          <dt className="text-xs font-bold uppercase tracking-wide text-[var(--text-faint)]">
            {labels.appliesToLabel}
          </dt>
          <dd className="mt-0.5 font-medium text-[var(--text-heading)]">{doc.appliesTo}</dd>
        </div>
      </dl>

      {doc.preamble && doc.preamble.length > 0 ? (
        <div className="flex flex-col gap-3">
          <Blocks blocks={doc.preamble} />
        </div>
      ) : null}

      <ol className="flex flex-col gap-4">
        {doc.sections.map((section, i) => (
          <li key={section.heading}>
            <RevealMaybe animate={animate} delay={Math.min(i, 6) * 50}>
              <article className="mk-glass flex flex-col gap-3 rounded-[var(--radius-lg)] p-6">
                <h2 className="flex items-baseline gap-3 font-display text-base font-bold text-[var(--text-heading)]">
                  <span className="text-sm font-extrabold text-[var(--brand)]">{i + 1}.</span>
                  {section.heading}
                </h2>
                <Blocks blocks={section.blocks} />
              </article>
            </RevealMaybe>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function LegalDocView({ slug }: { slug: LegalDocKey }) {
  const c = useMarketing();
  const l = c.legal;
  const doc = l.docs[slug];

  return (
    <>
      <section aria-labelledby="legal-title" className="cs-spotlight">
        <div className="mk-container flex flex-col items-start gap-5 py-12 lg:py-16">
          <Reveal delay={80}>
            <h1 id="legal-title" className="mk-title max-w-3xl">
              {doc.title}
            </h1>
          </Reveal>
          <Reveal delay={160}>
            <p className="mk-sub max-w-2xl">{doc.intro}</p>
          </Reveal>
        </div>
      </section>

      <section aria-label={doc.title} className="mk-section">
        <div className="mk-container max-w-3xl">
          <LegalDocContent
            doc={doc}
            labels={{
              effectiveLabel: l.effectiveLabel,
              appliesToLabel: l.appliesToLabel,
              contactLabel: l.contactLabel,
            }}
          />

          <Reveal delay={200}>
            <div className="mk-glass mt-6 flex flex-col gap-3 rounded-[var(--radius-lg)] p-5">
              <span className="text-xs font-bold uppercase tracking-wide text-[var(--text-faint)]">
                {l.contactLabel}
              </span>
              <a
                href={`mailto:${SITE.email}`}
                className="flex items-center gap-4 transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
                  <MailIcon className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="block font-display text-base font-bold text-[var(--text-heading)]">
                    {SITE.email}
                  </span>
                </span>
              </a>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
