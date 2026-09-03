"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import type { SignalSection } from "@/lib/api/signals";
import { useSectionBadge, useSectionBadges } from "./SectionBadges";

/**
 * The dismissible "N new" pill that sits beside a list page's heading.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THE WHOLE PILL IS THE DISMISS BUTTON
 * ─────────────────────────────────────────────────────────────────────────────
 * The obvious build is a label with a small × on the end. On a phone that × is
 * a ~14px target inside a 24px pill, which is below every touch guideline going
 * — and the miss lands on the label, which does nothing, so the badge appears
 * not to close. Making the ENTIRE pill the button gives a 100px+ target, one
 * unambiguous meaning, and one tooltip. The × is then a glyph, not a second
 * control competing with the first.
 *
 * That also settles what a click means. A pill that both filtered the list AND
 * had a dismiss inside it would be two verbs in one 100px object, and the user
 * would have to aim to pick between them.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY IT RENDERS NOTHING AT ZERO
 * ─────────────────────────────────────────────────────────────────────────────
 * A permanent "0 new" chip is furniture: it occupies the spot where the real
 * signal appears, so the eye stops checking that spot. The pill exists only
 * when there is something to say — which is what makes its appearance mean
 * something.
 */
export function NewArrivalsBadge({
  section,
  className,
}: {
  section: SignalSection;
  /** Extra classes for the wrapper — spacing is the caller's business. */
  className?: string;
}) {
  const { t } = useI18n();
  const badge = useSectionBadge(section);
  const { dismiss, loading } = useSectionBadges();
  // Local, so the exit animation can run on an element that is already gone
  // from the data. Without it the pill vanishes instantly on click and the
  // "I did that" feedback is lost.
  const [leaving, setLeaving] = React.useState(false);

  const count = badge?.count ?? 0;
  const show = !loading && count > 0;

  // Reset the leaving flag when a NEW arrival brings the pill back — otherwise
  // it would mount already mid-exit and never become visible.
  //
  // A RENDER-PHASE ADJUSTMENT, not an effect. React re-runs this component
  // immediately with the corrected state and never commits the wrong frame,
  // where an effect would paint one frame of an invisible pill first. Same
  // pattern (and same reason) as the accordion reset in Sidebar.tsx.
  const [prevCount, setPrevCount] = React.useState(count);
  if (count !== prevCount) {
    setPrevCount(count);
    if (count > 0) setLeaving(false);
  }

  /**
   * Take the element OUT of the tree once the exit animation has played.
   *
   * Without this the pill stayed mounted forever after a dismiss: invisible
   * (`opacity: 0`) and unclickable (`pointer-events: none`), but still a
   * `<button>` in the accessibility tree with the label "Mark these as seen".
   * Tab focus landed on it, screen readers announced it, and pressing it did
   * nothing. A control nobody can see is not gone — it is worse than gone,
   * because only some users meet it.
   *
   * The timer matches the 180ms transition in `.cs-arrivals--leaving` plus a
   * frame. It is cleaned up on unmount and re-armed if a new arrival cancels
   * the exit mid-flight.
   */
  React.useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => setLeaving(false), 220);
    return () => window.clearTimeout(t);
  }, [leaving]);

  if (!show && !leaving) return null;

  const label = badge?.capped ? "99+" : String(count);

  return (
    <button
      type="button"
      onClick={() => {
        setLeaving(true);
        dismiss(section);
      }}
      // The accessible name says what the CONTROL does, not what the number is
      // — a screen-reader user hearing "3 new users" on a button has no idea
      // what pressing it would do. The count is in the visible text either way.
      aria-label={t("signals.dismissAria")}
      title={t("signals.dismissTitle")}
      className={cn(
        "cs-arrivals group inline-flex max-w-full items-center gap-1.5 rounded-full",
        // Colours come from the `--arrivals-*` token pair, NOT from `danger`.
        // `text-danger` (#ef4444) on the light page surface measures 2.85:1 and
        // fails WCAG AA for 11.5px bold text; the tokens keep the hue and move
        // the lightness per theme. See globals.css.
        "border border-[var(--arrivals-border)] bg-[var(--arrivals-bg)] ps-2 pe-1.5 py-[3px]",
        "text-[11.5px] font-bold leading-[16px] text-[var(--arrivals-fg)]",
        "outline-none transition-all duration-200 ease-[var(--ease-out)]",
        "hover:border-[var(--arrivals-border-hover)] hover:bg-[var(--arrivals-bg-hover)] hover:shadow-[0_2px_10px_rgba(224,68,68,.25)]",
        "focus-visible:ring-2 focus-visible:ring-[var(--arrivals-border-hover)]",
        "active:scale-95",
        leaving && "cs-arrivals--leaving",
        className,
      )}
    >
      {/* The dot. Pure decoration, and the ONE animated thing — a pulsing
          number is unreadable, a pulsing 6px dot is a heartbeat. */}
      <span className="relative flex h-[6px] w-[6px] shrink-0">
        <span className="cs-arrivals-ping absolute inline-flex h-full w-full rounded-full bg-danger opacity-60" />
        {/* The DOT stays full `danger`, not the text token: it is a 6px shape,
            not text, so the contrast rule that governs the label does not apply
            to it — and the saturated red is what makes the pill read as an
            alert at a glance. */}
        <span className="relative inline-flex h-[6px] w-[6px] rounded-full bg-danger" />
      </span>

      <span className="truncate font-mono tabular-nums">{label}</span>
      {/* The word is hidden below `sm`: on a 360px screen the heading, the
          total-count chip and the page's action buttons are already competing
          for the row, and "new" is the least load-bearing token in it — the
          red dot and the number carry the meaning on their own. */}
      <span className="hidden truncate sm:inline">{t("signals.new")}</span>

      {/* The × is a glyph inside the button, never a nested <button>: a button
          inside a button is invalid HTML, and browsers repair it by splitting
          the outer one — which is how a click on the × ends up hitting a
          dangling half-element and doing nothing. */}
      <span
        aria-hidden
        className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-[var(--arrivals-fg)] opacity-60 transition-all group-hover:bg-[var(--arrivals-bg-hover)] group-hover:opacity-100"
      >
        <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </span>
    </button>
  );
}
