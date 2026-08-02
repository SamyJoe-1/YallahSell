"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n";

/**
 * Tips & Tricks — the BODY only.
 *
 * v1 shipped this as a self-contained bordered card with its own gradient
 * header, its own icon tile and its own chevron, then repeated that chrome
 * inside by giving every tip a bordered card of its own. Two levels of box for
 * five sentences of coaching.
 *
 * Here the trigger is a row of the deal sheet (`SheetDisclosure`) and this is
 * just what unfolds inside it: five hairline-separated lines with a numbered
 * marker. Same content, none of the frames.
 */
/**
 * The tag is colour-coded BY DISCIPLINE, not decoratively: money (margin,
 * budget) is green and amber, creative is accent, the operational ones are
 * blue and violet. Five tips is a list someone skims twice — the second time
 * they are looking for "the pricing one", and the colour is what they are
 * actually scanning for. A single grey caption made all five look identical.
 *
 * The token is fixed per tip and lives here beside its keys, so a tip can
 * never drift onto another discipline's colour by being reordered.
 */
const TIPS: {
  title: MessageKey;
  body: MessageKey;
  tag: MessageKey;
  tone: string;
}[] = [
  { title: "product.tip1Title", body: "product.tip1Body", tag: "product.tip1Tag", tone: "var(--color-success)" },
  { title: "product.tip2Title", body: "product.tip2Body", tag: "product.tip2Tag", tone: "var(--color-accent-500)" },
  { title: "product.tip3Title", body: "product.tip3Body", tag: "product.tip3Tag", tone: "var(--color-warning)" },
  { title: "product.tip4Title", body: "product.tip4Body", tag: "product.tip4Tag", tone: "var(--color-info)" },
  { title: "product.tip5Title", body: "product.tip5Body", tag: "product.tip5Tag", tone: "var(--brand)" },
];

export function TipsBody() {
  const { t } = useI18n();

  return (
    <ol className="flex flex-col divide-y divide-[var(--border-subtle)]">
      {TIPS.map((tip, i) => (
        <li key={tip.title} className="flex gap-2.5 py-2 first:pt-0 last:pb-0">
          <span
            aria-hidden="true"
            className="mt-px grid h-4 w-4 shrink-0 place-items-center rounded-[4px] bg-[color-mix(in_srgb,var(--color-accent-500)_18%,transparent)] text-[9.5px] font-extrabold text-[var(--color-accent-700)] dark:text-[var(--color-accent-300)]"
          >
            {i + 1}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
              <span className="text-[11.5px] font-extrabold text-[var(--text-heading)]">
                {t(tip.title)}
              </span>
              {/* Right after the title, as part of the same line — not pinned
                  to the row's trailing edge. It reads as the sentence's own
                  next word, and wraps under the title on narrow widths instead
                  of stranding whitespace between them.
                  Glass, not a solid chip: a tinted translucent fill over a
                  hairline of the same hue, so five of them down the list read
                  as one family in five colours instead of five stickers. The
                  text is the tone mixed toward the heading colour — that keeps
                  it legible on both themes (amber at full strength is
                  unreadable on a light tint) without a per-tone override. */}
              <span
                className="shrink-0 rounded-full border px-2 py-[3px] text-[8.5px] font-extrabold uppercase leading-none tracking-[0.1em] backdrop-blur-[2px]"
                style={{
                  borderColor: `color-mix(in srgb, ${tip.tone} 34%, transparent)`,
                  backgroundColor: `color-mix(in srgb, ${tip.tone} 13%, transparent)`,
                  color: `color-mix(in srgb, ${tip.tone} 72%, var(--text-heading))`,
                }}
              >
                {t(tip.tag)}
              </span>
            </span>
            <span className="mt-0.5 block text-[11.5px] leading-relaxed text-[var(--text-body)]/85">
              {t(tip.body)}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The disclosure row's marker. Lives here so the row and its body ship together. */
export const TipsIcon = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="h-3.5 w-3.5"
  >
    <path d="M9 18h6" />
    <path d="M10 21h4" />
    <path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2v.3h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2Z" />
  </svg>
);
