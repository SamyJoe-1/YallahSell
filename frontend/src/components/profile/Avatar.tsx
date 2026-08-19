"use client";

import * as React from "react";
import { gradientFor } from "./profile-art";

/**
 * A user's picture, or their initials.
 *
 * INITIALS RATHER THAN A GENERIC SILHOUETTE. A directory of forty accounts all
 * showing the same grey person is a directory you cannot scan; two letters on a
 * stable colour is recognisable at 32px and needs no network request.
 *
 * The colour is derived from the username, not random and not stored: the same
 * person is the same colour on every screen and after every reload, which is
 * what makes it usable as recognition rather than decoration. The palette and
 * the pairing rule live in `profile-art` because the generated COVER draws
 * from them too — the fallback avatar and the fallback cover on one card have
 * to look like they were designed together, and they only do if they share the
 * hash rather than each running their own.
 *
 * A GRADIENT, NOT A FLAT FILL, and the change is not decoration. A flat
 * monogram is what every half-built admin panel ships; against the composed
 * cover behind it, it was the one element on the card that still looked like a
 * placeholder — which is exactly the impression this whole change exists to
 * remove. The two stops are a harmonious pair (see `gradientFor`), so contrast
 * against white text is unchanged.
 */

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

  const [from, to] = gradientFor(username);
  return (
    <span
      aria-hidden
      style={{
        ...style,
        // 135deg matches the cover's gradient direction, so the light on the
        // two reads as coming from the same place.
        backgroundImage: `linear-gradient(135deg, ${from}, ${to})`,
        fontSize: size * 0.36,
        // A soft coloured lift instead of a hard border. Sized in `em` off the
        // font-size above so it scales with the avatar rather than being a
        // 32px-tuned shadow smeared across a 104px circle.
        boxShadow: `0 0.12em 0.4em -0.1em ${from}59`,
      }}
      className={`relative grid shrink-0 place-items-center overflow-hidden rounded-full font-bold leading-none text-white ${className}`}
    >
      {/* The highlight. A plain gradient circle reads flat at large sizes;
          this is the top-left sheen that makes it read as a rounded object.
          Non-interactive and inside `overflow-hidden`, so it cannot escape
          the circle or swallow a click on a control layered over it. */}
      <span
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(120% 100% at 25% 12%, rgba(255,255,255,0.34), rgba(255,255,255,0) 58%)",
        }}
      />
      <span className="relative">{initials}</span>
    </span>
  );
}
