import Image from "next/image";
import { assetUrl } from "@/lib/site";

/**
 * THE one cover frame. Every cover on the site — lead story, side cards, grid,
 * related posts, the article itself — renders through this, at exactly 16:9.
 * Bigger or smaller, never a different shape. Do not add an aspect override.
 */
export const COVER_RATIO = "aspect-[16/9]";

export function Cover({
  url,
  alt,
  label,
  sizes,
  priority = false,
  rounded = "rounded-2xl",
  hover = true,
}: {
  url: string | null;
  alt: string;
  label?: string | null;
  sizes: string;
  priority?: boolean;
  rounded?: string;
  hover?: boolean;
}) {
  const src = assetUrl(url);
  return (
    <div className={`cover-frame relative ${COVER_RATIO} w-full overflow-hidden bg-[var(--line)] ${rounded}`}>
      {src ? (
        <Image
          src={src}
          alt={alt}
          fill
          sizes={sizes}
          priority={priority}
          fetchPriority={priority ? "high" : undefined}
          className={`object-cover ${hover ? "card-img" : ""}`}
        />
      ) : (
        <div aria-hidden className="card-img grid h-full w-full place-items-center bg-[linear-gradient(135deg,#dbe8ff,#eff4ff_55%,#fff8eb)]">
          <span className="text-xs font-semibold uppercase tracking-[0.25em] text-[#1d4fd6]/70">{label ?? "YallahSell"}</span>
        </div>
      )}
    </div>
  );
}
