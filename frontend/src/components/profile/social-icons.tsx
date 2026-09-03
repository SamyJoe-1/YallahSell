import * as React from "react";

/**
 * One glyph per platform in `SOCIAL_PLATFORMS` (backend registry).
 *
 * INLINE SVG, not an icon font and not a remote image. Both alternatives make a
 * profile page wait on a second origin to render the thing that identifies the
 * person, and a font that fails to load leaves boxes where the links are.
 *
 * `currentColor` throughout, so a brand colour lives in the CSS next to the
 * rest of the theme rather than being baked into ten path fills that then
 * cannot follow dark mode.
 *
 * THE MAP IS THE ALLOW-LIST FOR RENDERING. A platform the server sends that has
 * no icon here renders nothing at all — see `SocialIcon` — which is the correct
 * failure: the backend already refuses unknown platforms, so a key arriving
 * without a glyph means this file is behind, not that the data is hostile.
 */

type IconProps = { className?: string };

const S = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const ICONS: Record<string, (p: IconProps) => React.ReactElement> = {
  website: ({ className }) => (
    <svg {...S} className={className} aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18" />
    </svg>
  ),
  facebook: ({ className }) => (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M14 8.5V7c0-.8.2-1.2 1.3-1.2H17V3h-2.6C11.5 3 10.7 4.6 10.7 7v1.5H9V11h1.7v10H14V11h2.3l.4-2.5H14Z" />
    </svg>
  ),
  instagram: ({ className }) => (
    <svg {...S} className={className} aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  ),
  tiktok: ({ className }) => (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M16.5 3h-2.7v11.4a2.4 2.4 0 1 1-2.4-2.4c.2 0 .4 0 .6.1V9.3a5.2 5.2 0 1 0 4.5 5.1V8.8a6.4 6.4 0 0 0 3.5 1V7.2a3.9 3.9 0 0 1-3.5-4.2Z" />
    </svg>
  ),
  // snapchat: ({ className }) => (
  //   <svg {...S} className={className} aria-hidden>
  //     <path d="M12 3c2.5 0 4.2 1.8 4.2 4.3 0 1 0 1.8-.1 2.5.5.2 1 .1 1.5-.1.6-.2 1 .5.6.9-.4.5-1 .8-1.6 1 .5 1.5 1.7 2.7 3.2 3 .4.1.4.6.1.8-.8.4-1.7.7-2.6.8-.2.5-.2 1-.9 1-.6 0-1.2-.3-2.2-.3-1.3 0-1.9 1.1-3.2 1.1s-1.9-1.1-3.2-1.1c-1 0-1.6.3-2.2.3-.7 0-.7-.5-.9-1-.9-.1-1.8-.4-2.6-.8-.3-.2-.3-.7.1-.8 1.5-.3 2.7-1.5 3.2-3-.6-.2-1.2-.5-1.6-1-.4-.4 0-1.1.6-.9.5.2 1 .3 1.5.1-.1-.7-.1-1.5-.1-2.5C7.8 4.8 9.5 3 12 3Z" />
  //   </svg>
  // ),
  x: ({ className }) => (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M17.5 3h3l-6.6 7.5L21.7 21h-6l-4.7-6.1L5.6 21h-3l7-8L2.6 3h6.2l4.2 5.6L17.5 3Zm-1 16h1.6L7.6 4.6H5.9L16.5 19Z" />
    </svg>
  ),
  // linkedin: ({ className }) => (
  //   <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
  //     <path d="M6.9 8.5H4V21h2.9V8.5ZM5.4 3a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4ZM20 13.7c0-3.2-1.7-4.6-4-4.6-1.8 0-2.7 1-3.1 1.7V8.5H10V21h2.9v-6.9c0-1.5.8-2.3 1.9-2.3 1.1 0 1.7.7 1.7 2.3V21H20v-7.3Z" />
  //   </svg>
  // ),
  youtube: ({ className }) => (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M21.6 7.2c-.2-.9-.9-1.6-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4c-.9.2-1.6.9-1.8 1.8C2 8.8 2 12 2 12s0 3.2.4 4.8c.2.9.9 1.6 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4c.9-.2 1.6-.9 1.8-1.8.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8ZM10 15.1V8.9l5.2 3.1L10 15.1Z" />
    </svg>
  ),
  telegram: ({ className }) => (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M21.7 4.3 2.9 11.5c-.9.4-.9 1.2 0 1.5l4.7 1.5 1.8 5.4c.2.6.4.8.9.8.4 0 .6-.2.9-.5l2.3-2.2 4.7 3.5c.9.5 1.5.2 1.7-.8l3.1-14.4c.3-1.2-.5-1.8-1.3-1.5ZM9.6 14.1 18 8.8l-6.9 6.4-.3 3-1.2-4.1Z" />
    </svg>
  ),
  whatsapp: ({ className }) => (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2Zm0 18.2c-1.6 0-3.1-.4-4.4-1.2l-.3-.2-3.1.8.8-3-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.6-6.1c-.3-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.6.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4 0-.5.2-.7l.4-.5.2-.4v-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.4-.3.3-.9.9-.9 2.2s1 2.6 1.1 2.8c.1.2 1.9 3 4.7 4.1 1.9.7 2.3.6 2.7.6.5 0 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.6-.3Z" />
    </svg>
  ),
};

/**
 * Render one platform's glyph, or nothing when we have no icon for it.
 *
 * Returning null rather than a placeholder is the point: this component is what
 * the profile's icon row calls, and an unlabelled generic circle linking off
 * the site is exactly the phishing-shaped element the platform allow-list on
 * the server exists to prevent.
 */
export function SocialIcon({
  platform,
  className = "h-[18px] w-[18px]",
}: {
  platform: string;
  className?: string;
}) {
  const Glyph = ICONS[platform];
  return Glyph ? <Glyph className={className} /> : null;
}

export function hasSocialIcon(platform: string): boolean {
  return platform in ICONS;
}
