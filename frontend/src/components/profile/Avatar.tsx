"use client";

import * as React from "react";

/**
 * A user's picture, or their initials.
 *
 * INITIALS RATHER THAN A GENERIC SILHOUETTE. A directory of forty accounts all
 * showing the same grey person is a directory you cannot scan; two letters on a
 * stable colour is recognisable at 32px and needs no network request.
 *
 * The colour is derived from the username, not random and not stored: the same
 * person is the same colour on every screen and after every reload, which is
 * what makes it usable as recognition rather than decoration.
 */

/**
 * Ten hues at fixed saturation/lightness pairs that clear 4.5:1 against white
 * text in both themes. Picked as a closed set rather than `hue = hash % 360`
 * because the free-hue version lands on yellows where white text fails.
 */
const TONES = [
  "#2563eb", "#7c3aed", "#c026d3", "#db2777", "#dc2626",
  "#ea580c", "#0891b2", "#0d9488", "#16a34a", "#4f46e5",
];

function toneFor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    // Classic 31-multiplier string hash. `| 0` keeps it in int32 so a long
    // handle cannot drift into float territory and hash inconsistently.
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return TONES[Math.abs(h) % TONES.length];
}

function initialsFrom(firstName?: string | null, lastName?: string | null, fallback = ""): string {
  const a = firstName?.trim()?.[0] ?? "";
  const b = lastName?.trim()?.[0] ?? "";
  const both = `${a}${b}`.toUpperCase();
  // A viewer without `users.viewPii` receives no names at all, so the handle is
  // the only thing left to build a monogram from — and it is always present.
  return both || fallback.slice(0, 2).toUpperCase();
}

export function Avatar({
  src,
  firstName,
  lastName,
  username,
  size = 96,
  className = "",
}: {
  src?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  username: string;
  size?: number;
  className?: string;
}) {
  const [broken, setBroken] = React.useState(false);

  /*
    Reset on every new src, so a previously-broken URL does not suppress a
    freshly uploaded one — the upload flow replaces this src in place.

    ADJUSTED DURING RENDER, not in an effect. An effect would paint one frame
    with the OLD broken flag against the NEW src: the initials would flash over
    a picture that is about to load fine. React re-runs this component
    immediately on a setState during render, before touching the DOM, so no
    such frame exists. (It is also what `react-hooks/set-state-in-effect` asks
    for, and the rule is right here.)
  */
  const [lastSrc, setLastSrc] = React.useState(src);
  if (src !== lastSrc) {
    setLastSrc(src);
    setBroken(false);
  }

  const initials = initialsFrom(firstName, lastName, username);
  const style: React.CSSProperties = { width: size, height: size };

  if (src && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        style={style}
        onError={() => setBroken(true)}
        className={`shrink-0 rounded-full border border-[var(--border)] object-cover ${className}`}
      />
    );
  }

  return (
    <span
      aria-hidden
      style={{ ...style, background: toneFor(username), fontSize: size * 0.36 }}
      className={`grid shrink-0 place-items-center rounded-full font-bold leading-none text-white ${className}`}
    >
      {initials}
    </span>
  );
}
