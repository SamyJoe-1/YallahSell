import type { CSSProperties } from "react";
import { AD_SLOTS, type SlotKey } from "@/lib/ads";
import type { AdConfig } from "@/lib/api";
import { type Locale, t } from "@/lib/i18n";
import { assetUrl } from "@/lib/site";
import { AdFill } from "./AdFill";

const SHOW_PLACEHOLDERS = process.env.NEXT_PUBLIC_BLOG_AD_PLACEHOLDERS === "1";

/**
 * A reserved ad box. Server-rendered at its final size so nothing below it
 * ever moves (CLS = 0) — whether the slot fills, stays empty or is blocked.
 *
 *  - provider `off` → renders nothing at all (no empty gaps in production),
 *    unless NEXT_PUBLIC_BLOG_AD_PLACEHOLDERS=1, which draws labelled dashed
 *    boxes at every size so layouts can be reviewed and sold.
 *  - `direct` → weighted creative rotation on the client (static page, fresh
 *    pick per view), counted on 50%-visible-for-1s (IAB viewability).
 *  - `adsense` → <ins class="adsbygoogle"> sized to the box; the AdSense
 *    script loads once, lazily, when the first slot nears the viewport.
 */
export function AdSlot({
  slot,
  config,
  locale,
  className = "",
}: {
  slot: SlotKey;
  config: AdConfig;
  locale: Locale;
  className?: string;
}) {
  const spec = AD_SLOTS[slot];
  const cfg = config.slots.find((s) => s.key === slot);
  const live =
    cfg &&
    ((cfg.provider === "direct" && cfg.creatives.length > 0) ||
      (cfg.provider === "adsense" && !!cfg.adsenseSlotId && !!config.adsenseClient));
  if (!live && !SHOW_PLACEHOLDERS) return null;

  const m = spec.mobile;
  const d = spec.desktop;
  // Breakpoint-specific reserved size via custom properties; a breakpoint
  // with no size hides the slot entirely there (e.g. half-page on mobile).
  const style = {
    "--mw": m ? `${m.w}px` : "0px",
    "--mh": m ? `${m.h + 18}px` : "0px",
    "--dw": d ? `${d.w}px` : "0px",
    "--dh": d ? `${d.h + 18}px` : "0px",
  } as CSSProperties;
  const vis = `${m ? "block" : "hidden"} ${d ? "md:block" : "md:hidden"}`;

  return (
    <aside
      aria-label={t(locale).advertisement}
      className={`${vis} ${className}`}
      style={style}
      data-nosnippet
    >
      <div className="ys-box h-[var(--mh)] w-[var(--mw)] md:h-[var(--dh)] md:w-[var(--dw)]">
        <span className="ys-tag self-start">{t(locale).advertisement}</span>
        {live && cfg ? (
          <AdFill
            slot={slot}
            provider={cfg.provider as "direct" | "adsense"}
            adsenseClient={config.adsenseClient}
            adsenseSlotId={cfg.adsenseSlotId}
            creatives={cfg.creatives.map((c) => ({
              ...c,
              imageUrl: assetUrl(c.imageUrl) ?? c.imageUrl,
              mobileImageUrl: assetUrl(c.mobileImageUrl),
            }))}
            sponsoredLabel={t(locale).sponsored}
          />
        ) : (
          <div className="grid h-full w-full place-items-center rounded-xl border border-dashed border-[var(--line)] text-xs text-[var(--muted)]">
            {spec.label} · {m ? `${m.w}×${m.h}` : "—"} / {d ? `${d.w}×${d.h}` : "—"}
          </div>
        )}
      </div>
    </aside>
  );
}
