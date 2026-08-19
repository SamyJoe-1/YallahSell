"use client";

import * as React from "react";
import { gradientFor, rngFor } from "./profile-art";

/**
 * THE COVER — the uploaded image, or artwork generated from the handle.
 *
 * WHY THIS EXISTS AT ALL. The previous card drew a flat brand band, and the
 * reasoning written on it was that "a cover image is a second upload, a second
 * moderation surface and a second thing to go missing". That held while there
 * was no cover to upload; the moment there is one, the flat band becomes the
 * thing every profile with an empty column falls back to — and an empty
 * column is the majority case, because almost nobody sets a cover. A default
 * that looks unset makes the whole feature look unfinished.
 *
 * So the fallback is not a placeholder. It is a composed piece of artwork,
 * different for every handle, that a user is allowed to be happy with. The
 * upload is then an improvement rather than a repair.
 *
 * PURE SVG, NO NETWORK, NO CANVAS. It renders identically on the server and in
 * the browser (see `profile-art`: everything is a function of the handle), so
 * there is no hydration mismatch, no image request, no layout shift, and
 * nothing to 404 the way a stock JPEG in `/public` eventually does. It also
 * costs nothing at 40 rows on a directory page.
 *
 * DECORATIVE, THEREFORE `aria-hidden`. Nothing here carries information a
 * screen reader needs — the name, handle and status sit next to it as text —
 * and announcing "abstract gradient" on every profile would be pure noise.
 */
export function ProfileCover({
  src,
  /** The handle. Same seed as the avatar, so the two always harmonise. */
  seed,
  className = "",
  /** Set on the editor's copy so a broken URL cannot look like a saved cover. */
  onBroken,
}: {
  src?: string | null;
  seed: string;
  className?: string;
  onBroken?: () => void;
}) {
  const [broken, setBroken] = React.useState(false);

  /*
    Reset on every new src — same pattern, and same reason, as `Avatar`:
    adjusted DURING RENDER rather than in an effect, so a freshly uploaded
    cover is never suppressed for one frame by the previous URL's failure.
  */
  const [lastSrc, setLastSrc] = React.useState(src);
  if (src !== lastSrc) {
    setLastSrc(src);
    setBroken(false);
  }

  if (src && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        aria-hidden
        onError={() => {
          setBroken(true);
          onBroken?.();
        }}
        className={`h-full w-full object-cover ${className}`}
      />
    );
  }

  return <GeneratedCover seed={seed} className={className} />;
}

/**
 * The artwork itself.
 *
 * `preserveAspectRatio="xMidYMid slice"` rather than `none`: the band is short
 * and very wide on a desktop and nearly square on a phone, and stretching the
 * blobs to fit turns circles into ellipses that read as a rendering bug. Slice
 * crops instead, which is what a photograph in the same slot would do.
 *
 * The composition is fixed and the VARIATION is in the parameters — four soft
 * blobs, a diagonal light sweep and a dot field, all positioned by the seeded
 * generator. Randomising the composition itself produced covers that were
 * occasionally empty on one side; randomising within a fixed composition
 * cannot.
 */
function GeneratedCover({ seed, className = "" }: { seed: string; className?: string }) {
  // Recomputed only when the handle changes. It is cheap, but this component
  // also renders inside a form that re-renders on every keystroke.
  const art = React.useMemo(() => {
    const [from, to] = gradientFor(seed);
    const rnd = rngFor(seed);
    const blobs = Array.from({ length: 4 }, (_, i) => ({
      // Spread across the width in four bands so no cover ends up with all
      // four blobs stacked in one corner and a bare half.
      cx: 12 + i * 25 + rnd() * 14,
      cy: 20 + rnd() * 60,
      r: 18 + rnd() * 22,
      // Alternating so the pair of hues both appear regardless of where the
      // blobs land — a cover painted in one colour reads as a flat band again.
      fill: i % 2 === 0 ? "#ffffff" : to,
      opacity: 0.10 + rnd() * 0.16,
    }));
    // The sweep's angle is the only structural variable: shallow on some
    // handles, steep on others, which is what stops a wall of covers on the
    // users list from looking like one repeated texture.
    const sweep = 8 + rnd() * 22;
    return { from, to, blobs, sweep, id: `pc-${Math.abs(hashLike(seed))}` };
  }, [seed]);

  return (
    <svg
      viewBox="0 0 100 60"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
      className={`h-full w-full ${className}`}
    >
      <defs>
        {/* Ids are namespaced by the handle. Two covers on one page (the
            editor's live copy and a preview, or a directory of them) would
            otherwise share `#g` — and in SVG the LAST definition wins for
            everyone, so every cover would silently take the last one's
            colours. */}
        <linearGradient id={`${art.id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={art.from} />
          <stop offset="100%" stopColor={art.to} />
        </linearGradient>
        <filter id={`${art.id}-blur`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="8" />
        </filter>
        <pattern
          id={`${art.id}-dots`}
          width="4"
          height="4"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="1" cy="1" r="0.35" fill="#ffffff" opacity="0.22" />
        </pattern>
        {/* Bottom-weighted darkening. The avatar and the name overlap the
            lower edge of this band, and white text over a light blob is the
            one failure mode a generated background can produce. */}
        <linearGradient id={`${art.id}-veil`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="55%" stopColor="#000000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.28" />
        </linearGradient>
      </defs>

      <rect width="100" height="60" fill={`url(#${art.id}-g)`} />

      <g filter={`url(#${art.id}-blur)`}>
        {art.blobs.map((b, i) => (
          <circle
            key={i}
            cx={b.cx}
            cy={b.cy}
            r={b.r}
            fill={b.fill}
            opacity={b.opacity}
          />
        ))}
      </g>

      {/* The light sweep — a wide translucent band across the whole face. It
          is what makes the result read as "designed" rather than as a blurred
          gradient, and it is drawn ABOVE the blobs so it catches them. */}
      <path
        d={`M -10 ${60 - art.sweep} L 110 ${art.sweep - 12} L 110 ${art.sweep + 4} L -10 ${60 - art.sweep + 16} Z`}
        fill="#ffffff"
        opacity="0.10"
      />

      <rect width="100" height="60" fill={`url(#${art.id}-dots)`} />
      <rect width="100" height="60" fill={`url(#${art.id}-veil)`} />
    </svg>
  );
}

/** Local, tiny, and only used to namespace the SVG ids above. */
function hashLike(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return h;
}
