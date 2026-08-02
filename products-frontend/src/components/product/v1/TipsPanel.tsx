"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n";
import { Collapse } from "./Collapse";

/**
 * Tips & Tricks — a collapsed, low-footprint coach for the seller.
 *
 * ONE ACCENT, NOT A RAINBOW. The section leans on a single amber accent (the
 * same hue as its lightbulb) against neutral surfaces — inviting enough to
 * open, restrained enough to read as professional rather than a toy. Closed it
 * is one row with a soft accent wash; open, each tip is a clean card with an
 * accent number chip and a muted category tag.
 *
 * Low-cost: it stays a single row until asked for, and the smooth-height
 * Collapse keeps the still-mounted content out of the tab order while closed.
 */

const TIPS: { title: MessageKey; body: MessageKey; tag: MessageKey }[] = [
  { title: "product.tip1Title", body: "product.tip1Body", tag: "product.tip1Tag" },
  { title: "product.tip2Title", body: "product.tip2Body", tag: "product.tip2Tag" },
  { title: "product.tip3Title", body: "product.tip3Body", tag: "product.tip3Tag" },
  { title: "product.tip4Title", body: "product.tip4Body", tag: "product.tip4Tag" },
  { title: "product.tip5Title", body: "product.tip5Body", tag: "product.tip5Tag" },
];

export function TipsPanel({ className }: { className?: string }) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);

  return (
    <section
      className={cn(
        "overflow-hidden rounded-[var(--radius-md)] border transition-colors",
        open
          ? "border-[var(--color-accent-500)]"
          : "border-[color-mix(in_srgb,var(--color-accent-500)_35%,var(--border))] hover:border-[var(--color-accent-500)]",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="product-tips"
        className="relative flex w-full items-center gap-3 overflow-hidden bg-[linear-gradient(100deg,color-mix(in_srgb,var(--color-accent-500)_10%,var(--surface))_0%,var(--surface)_65%)] px-4 py-3 text-start focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--ring)]"
      >
        {!open && <span className="cs-roi-sheen" aria-hidden="true" />}
        <span
          aria-hidden="true"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-[image:linear-gradient(140deg,var(--color-accent-300)_0%,var(--color-accent-500)_100%)] text-[var(--color-accent-950)] shadow-[0_3px_12px_-3px_var(--color-accent-500)] ring-1 ring-inset ring-white/40"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={cn("h-5 w-5", !open && "cs-roi-icon")}
          >
            <path d="M9 18h6" />
            <path d="M10 21h4" />
            <path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2v.3h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2Z" />
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-extrabold text-[var(--text-heading)]">
            {t("product.tips")}
          </span>
          <span className="block truncate text-[11.5px] text-[var(--text-body)]/80">
            {t("product.tipsSub")}
          </span>
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "shrink-0 rounded-full border border-[var(--border)] p-1 text-[var(--color-accent-600)] transition-transform duration-300",
            open && "rotate-180",
          )}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-3.5 w-3.5"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>

      <Collapse open={open} id="product-tips">
        <ol className="flex flex-col gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-3.5 py-3.5">
          {TIPS.map((tip, i) => (
            <li
              key={tip.title}
              className="flex gap-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface)] p-2.5"
            >
              <span
                aria-hidden="true"
                className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--color-accent-500)_16%,transparent)] text-[12px] font-extrabold text-[var(--color-accent-700)] dark:text-[var(--color-accent-300)]"
              >
                {i + 1}
              </span>
              <span className="min-w-0">
                <span className="mb-0.5 flex flex-wrap items-center gap-2">
                  <span className="text-[12.5px] font-bold text-[var(--text-heading)]">
                    {t(tip.title)}
                  </span>
                  <span className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-px text-[9px] font-bold uppercase tracking-wide text-[var(--text-body)]/70">
                    {t(tip.tag)}
                  </span>
                </span>
                <span className="block text-[12px] leading-relaxed text-[var(--text-body)]/85">
                  {t(tip.body)}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </Collapse>
    </section>
  );
}
