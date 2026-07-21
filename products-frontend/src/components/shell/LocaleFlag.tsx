/**
 * Flags for the language switcher.
 *
 * Inline SVG rather than files in /public: these render at 20×14 in a dropdown
 * that is open for a second at a time, so three extra network round-trips (and
 * three cache entries, and a layout shift while they land) buys nothing. They
 * are also theme-independent and never 404.
 *
 * The flag stands for the LANGUAGE, not a country — English is shown with the
 * Union Jack and Arabic with the Saudi flag because that is what the audience
 * reads as "this language", which is the same convention project 1 uses.
 */

export type FlagCode = "gb" | "sa" | "ru";

export function LocaleFlag({
  code,
  label,
  className = "h-3.5 w-5",
}: {
  code: FlagCode;
  label: string;
  className?: string;
}) {
  const common = {
    className: `${className} shrink-0 rounded-[2px] shadow-[0_0_0_1px_rgba(0,0,0,.08)]`,
    role: "img" as const,
    "aria-label": label,
  };

  if (code === "sa") {
    return (
      <svg viewBox="0 0 30 20" {...common}>
        <rect width="30" height="20" fill="#006c35" />
        <rect x="6" y="13.2" width="18" height="1.5" rx=".6" fill="#fff" />
        <path d="M8 12.4h14v-.9H8z" fill="#fff" />
        <path
          d="M10 6.2c0 1.6.6 2.7 2 2.7s2-1 2-2.4v-.6h1v.6c0 1.4.7 2.4 2 2.4s2-1.1 2-2.7"
          fill="none"
          stroke="#fff"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (code === "ru") {
    return (
      <svg viewBox="0 0 30 20" {...common}>
        <rect width="30" height="20" fill="#fff" />
        <rect y="6.67" width="30" height="6.67" fill="#0039a6" />
        <rect y="13.33" width="30" height="6.67" fill="#d52b1e" />
      </svg>
    );
  }

  // gb
  return (
    <svg viewBox="0 0 30 20" {...common}>
      <rect width="30" height="20" fill="#012169" />
      <path d="M0 0 30 20M30 0 0 20" stroke="#fff" strokeWidth="4" />
      <path
        d="M0 0 30 20M30 0 0 20"
        stroke="#c8102e"
        strokeWidth="2.2"
        clipPath="url(#gbClip)"
      />
      <path d="M15 0v20M0 10h30" stroke="#fff" strokeWidth="6.5" />
      <path d="M15 0v20M0 10h30" stroke="#c8102e" strokeWidth="4" />
    </svg>
  );
}
