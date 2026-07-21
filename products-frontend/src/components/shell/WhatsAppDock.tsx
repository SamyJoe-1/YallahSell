"use client";

/**
 * Floating WhatsApp contact.
 *
 * Placement: bottom-END (right in LTR, left in RTL). The theme capsule owns the
 * bottom-LEFT edge, so anchoring to the end keeps them from ever colliding —
 * and in RTL the two swap together, because `inset-inline-end` mirrors while
 * the theme capsule deliberately does not.
 *
 * Motion, so it reads as a live channel instead of a sticker:
 *   - two staggered sonar rings breathe outward on a slow loop;
 *   - the button itself bobs gently and tilts on hover;
 *   - a label panel unfurls on hover/focus, so the affordance is explicit
 *     without permanently occupying the corner;
 *   - a one-shot attention nudge fires ~6s after load, then never again — a
 *     permanent wiggle is an irritation, a single nudge is a prompt.
 *
 * Colour: WhatsApp brand green, which sits far enough from the site's teal to
 * read as a distinct action while staying in the same cool family. The ring and
 * shadow carry the green so it holds contrast on both the light page and the
 * dark one, and the glyph is white in both — never theme-dependent, because the
 * green surface is constant.
 *
 * Accessibility: it is an anchor (not a button) so it opens in a new tab
 * natively, keeps its accessible name when the label is collapsed, and every
 * animation here is disabled under prefers-reduced-motion in globals.css.
 */
import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { CONTACT } from "@/lib/site";

export function WhatsAppDock() {
  const { t } = useI18n();
  const [nudge, setNudge] = React.useState(false);

  React.useEffect(() => {
    const id = window.setTimeout(() => setNudge(true), 6000);
    const off = window.setTimeout(() => setNudge(false), 7800);
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(off);
    };
  }, []);

  return (
    <a
      href={CONTACT.whatsapp}
      target="_blank"
      rel="noopener noreferrer"
      className={`cs-wa-dock${nudge ? " cs-wa-nudge" : ""}`}
      aria-label={`${t("contact.whatsapp")} — ${CONTACT.whatsappDisplay}`}
    >
      {/* Sonar rings — decorative, never hit-testable */}
      <span className="cs-wa-ring" aria-hidden />
      <span className="cs-wa-ring cs-wa-ring-2" aria-hidden />

      <span className="cs-wa-btn">
        <WhatsAppGlyph className="cs-wa-icon" />
      </span>

      {/* Unfurling label */}
      <span className="cs-wa-label" aria-hidden>
        <span className="cs-wa-label-title">{t("contact.whatsapp")}</span>
        <span className="cs-wa-label-sub">{t("contact.whatsappSub")}</span>
      </span>
    </a>
  );
}

function WhatsAppGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} fill="currentColor" aria-hidden>
      <path d="M16.02 3.2c-7.06 0-12.8 5.73-12.8 12.79 0 2.25.59 4.45 1.71 6.39L3.1 28.8l6.6-1.73a12.76 12.76 0 0 0 6.31 1.66h.01c7.05 0 12.79-5.74 12.79-12.8 0-3.42-1.33-6.63-3.74-9.05a12.7 12.7 0 0 0-9.05-3.75Zm0 23.32h-.01c-1.9 0-3.77-.51-5.4-1.48l-.39-.23-4.02 1.05 1.07-3.92-.25-.4a10.6 10.6 0 0 1-1.63-5.67c0-5.87 4.78-10.64 10.64-10.64 2.84 0 5.51 1.11 7.52 3.12a10.56 10.56 0 0 1 3.11 7.53c0 5.87-4.77 10.64-10.64 10.64Zm5.84-7.97c-.32-.16-1.89-.93-2.18-1.04-.29-.11-.5-.16-.71.16-.21.32-.82 1.04-1.01 1.25-.18.21-.37.24-.69.08-.32-.16-1.35-.5-2.57-1.59-.95-.85-1.59-1.89-1.78-2.21-.18-.32-.02-.5.14-.66.15-.14.32-.37.48-.56.16-.19.21-.32.32-.53.11-.21.05-.4-.03-.56-.08-.16-.71-1.73-.98-2.37-.26-.62-.52-.53-.71-.54l-.61-.01c-.21 0-.56.08-.85.4-.29.32-1.11 1.09-1.11 2.66s1.14 3.08 1.3 3.29c.16.21 2.24 3.43 5.44 4.81.76.33 1.35.52 1.81.67.76.24 1.46.21 2.01.13.61-.09 1.89-.77 2.16-1.52.26-.75.26-1.38.18-1.52-.08-.13-.29-.21-.61-.37Z" />
    </svg>
  );
}
