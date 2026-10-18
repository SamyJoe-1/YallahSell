import Image from "next/image";
import { cn } from "@/lib/cn";

/**
 * Horizontal brand lockup (PNG assets in /public/brand). Both light/dark
 * PNGs render and CSS `dark:` picks the visible one — no client-side theme
 * read, no hydration mismatch (same convention as the dashboard BrandLogo).
 */
type LogoTone = "auto" | "on-dark";

/**
 * "auto" follows the site theme (light PNG in light mode, dark-surface PNG
 * in dark mode) — use on surfaces that themselves follow the theme.
 * "on-dark" is for surfaces that are always dark regardless of site theme
 * (e.g. the footer's glass chip) — it always renders the dark-surface PNG,
 * since the theme's own light/dark state can't be trusted to contrast
 * against a surface that doesn't change with it.
 */
export function Logo({
  className,
  tone = "auto",
  priority = false,
}: {
  className?: string;
  tone?: LogoTone;
  /** Pass true when this instance renders above the fold (site header, auth
   * shell) so Next.js preloads it instead of flagging it as a lazy-loaded LCP
   * element. Leave false for below-the-fold instances like the footer. */
  priority?: boolean;
}) {
  const onDark = tone === "on-dark";
  return (
    <span className={cn("relative inline-block h-11 w-[175px] align-middle", className)}>
      {onDark ? (
        <Image
          src="/brand/logo-horizontal-dark.png"
          alt="YallahSell"
          fill
          sizes="175px"
          quality={60}
          priority={priority}
          className="object-contain object-left"
        />
      ) : (
        <>
          <Image
            src="/brand/logo-horizontal.png"
            alt="YallahSell"
            fill
            sizes="175px"
          quality={60}
            priority={priority}
            className="object-contain object-left dark:hidden"
          />
          <Image
            src="/brand/logo-horizontal-dark.png"
            alt="YallahSell"
            fill
            sizes="175px"
          quality={60}
            priority={priority}
            className="hidden object-contain object-left dark:block"
          />
        </>
      )}
    </span>
  );
}
