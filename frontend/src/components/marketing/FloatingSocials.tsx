"use client";

import * as React from "react";
import { SOCIAL_LINKS } from "@/lib/marketing/content";
import { SOCIAL_ICONS, ShareIcon, CloseIcon } from "@/components/marketing/icons";
import { cn } from "@/lib/cn";

/**
 * Floating social widget — flush bottom-left corner, sharing the edge with
 * the theme capsule (separated by z-index, not offset, per the owner's
 * spec). Channels sit on two concentric arcs around the trigger — 2 close
 * in, 4 further out — sweeping from due-east to due-north so the whole
 * shape opens up into the visible page instead of off past the corner.
 *
 * Open/close is a vortex: every icon starts collapsed exactly on the
 * trigger, spun several turns and scaled to zero; opening un-spins it out to
 * its ring position, closing sucks it back in the same rotational direction
 * — it reads as being flung out of, and pulled back into, a tornado at the
 * trigger. See `.mk-social-orbit` / `.mk-social-btn` in globals.css for the
 * mechanics (CSS trig functions compute each ring position from
 * `--angle`/`--radius`; no JS math on every frame).
 */

/** Official channel colours — used only for the hover tint. */
const BRAND_COLORS: Record<string, string> = {
  whatsapp: "#25D366",
  youtube: "#FF0000",
  instagram: "#E4405F",
  facebook: "#1877F2",
  tiktok: "#111111",
  // linkedin: "#0077B5",
  x: "#111111",
  // snapchat: "#F7C700",
  // pinterest: "#E60023",
};

/**
 * Ring geometry — every gap here is ~6px, deliberately.
 *
 * At radius R, N icons across an arc of span S sit `2R·sin(S/2(N-1))` apart
 * centre-to-centre. The radii and angle tables below are solved for a ~6px
 * gap everywhere the eye checks it: trigger→ring1, neighbours within each
 * ring, and ring1→ring2. Ring 1 carries 2 icons, ring 2 the other 4, with
 * ring 2 staggered into ring 1's angular gaps (never aligned into spokes).
 * Whole cluster fits in a ~114px radius — same footprint as the old 3+6.
 */
const RING1_RADIUS = "3rem"; // 48px — 2 icons over 56°
const RING1_ANGLES = [24, 80]; // degrees, 0 = east, 90 = north

/** Ring 2: the other four, one radius out, offset half a step so they tuck
 *  into the gaps of ring 1 rather than sitting directly behind it. */
const RING2_RADIUS = "5.9rem"; // 94px — 4 icons over 90°
const RING2_ANGLES = [10, 40, 70, 100];

function ringFor(index: number): { angle: number; radius: string; ring: 1 | 2 } {
  if (index < RING1_ANGLES.length) {
    return { angle: RING1_ANGLES[index], radius: RING1_RADIUS, ring: 1 };
  }
  const i = index - RING1_ANGLES.length;
  return { angle: RING2_ANGLES[i] ?? 90, radius: RING2_RADIUS, ring: 2 };
}

export function FloatingSocials({ label = "Follow us" }: { label?: string }) {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);

  // Close on outside click / Escape — the arcs overlay page content.
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      // dir="ltr" keeps the widget pinned to the same physical corner in
      // both locales, like the theme capsule it shares an edge with.
      dir="ltr"
      className="mk-socials-dock"
    >
      <div className="mk-socials-stage" data-open={open}>
        {SOCIAL_LINKS.map((social, i) => {
          const Icon = SOCIAL_ICONS[social.id];
          const color = BRAND_COLORS[social.id] ?? "var(--brand)";
          const { angle, radius, ring } = ringFor(i);
          // Ring 1 leads the reveal, ring 2 follows a beat later — reads as
          // an expanding ripple rather than everything firing at once.
          const delay = ring === 1 ? i * 45 : 140 + (i - RING1_ANGLES.length) * 35;
          return (
            <div
              key={social.id}
              className="mk-social-orbit"
              style={
                {
                  "--angle": `${angle}deg`,
                  "--radius": radius,
                  "--social-delay": `${delay}ms`,
                } as React.CSSProperties
              }
            >
              <a
                href={social.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={social.label}
                tabIndex={open ? 0 : -1}
                className="mk-social-btn group"
                style={{ "--social-color": color } as React.CSSProperties}
              >
                <span className="mk-social-tip">{social.label}</span>
                <Icon className="h-[18px] w-[18px] transition-transform duration-300 group-hover:rotate-6" />
              </a>
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={label}
          aria-expanded={open}
          className={cn("mk-socials-trigger", open && "mk-socials-trigger-open")}
        >
          {open ? <CloseIcon className="h-5 w-5" /> : <ShareIcon className="h-5 w-5" />}
          {!open && <span aria-hidden className="mk-socials-ping" />}
        </button>
      </div>
    </div>
  );
}
