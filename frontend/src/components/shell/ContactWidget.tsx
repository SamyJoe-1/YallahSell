"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { SITE } from "@/lib/marketing/content";
import { fetchMyAgencyContact } from "@/lib/api/agency";

/**
 * Sidebar footer widget — the permanent occupant of the bottom slot (which used
 * to hold Performance logs / Settings / Logout). Glassy card tinted toward the
 * WhatsApp green, tuned for both themes via color-mix against the surface
 * tokens, so it never hardcodes a light-only background.
 *
 * Collapsed sidebar renders just the round icon button (the card would be
 * cropped by --sidebar-w-collapsed).
 */

const WA_GREEN = "#25D366";

function WhatsappGlyph({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.6 0-3.1-.4-4.4-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.6-6.1c-.3-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1-.2.3-.6.8-.8 1-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.4-3c-.3-.4 0-.5.1-.7l.4-.5c.1-.2.2-.3.3-.5v-.5c0-.1-.5-1.4-.7-1.9-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.2s1 2.5 1.1 2.7c.1.2 1.9 3 4.6 4.2l1.6.6c.6.2 1.2.2 1.7.1.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2l-.3-.4Z" />
    </svg>
  );
}

/** Support headset — the card's identity mark (the WhatsApp glyph belongs to
 *  the CTA only, so the same logo never appears twice in one card). */
function HeadsetGlyph({ size = 17 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <path d="M4 13h1.5A1.5 1.5 0 0 1 7 14.5v3A1.5 1.5 0 0 1 5.5 19H5a2 2 0 0 1-2-2v-2a2 2 0 0 1 1-2ZM20 13h-1.5a1.5 1.5 0 0 0-1.5 1.5v3a1.5 1.5 0 0 0 1.5 1.5h.5a2 2 0 0 0 2-2v-2a2 2 0 0 0-1-2Z" />
      <path d="M19 19v.5a2.5 2.5 0 0 1-2.5 2.5H13" />
    </svg>
  );
}

function PhoneGlyph({ size = 13 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92Z" />
    </svg>
  );
}

export function ContactWidget({ collapsed }: { collapsed: boolean }) {
  const { t } = useI18n();
  const label = t("shell.contactUs");
  // 127 — a merchant under an agency reaches ITS agency, not the platform.
  const [agencyPhone, setAgencyPhone] = React.useState<{ href: string; display: string } | null>(null);
  React.useEffect(() => {
    let live = true;
    fetchMyAgencyContact()
      .then((c) => {
        if (!live || !c?.phone) return;
        const dial = (c.dial ?? "").replace(/D/g, "");
        setAgencyPhone({ href: `https://wa.me/${dial}${c.phone}`, display: `+${dial} ${c.phone}` });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const waHref = agencyPhone?.href ?? SITE.whatsapp;
  const waDisplay = agencyPhone?.display ?? SITE.whatsappDisplay;

  if (collapsed) {
    return (
      <a
        href={waHref}
        target="_blank"
        rel="noopener noreferrer"
        title={`${label} — ${waDisplay}`}
        className="mx-auto grid h-9 w-9 place-items-center rounded-full text-white shadow-[0_2px_8px_-4px_rgba(18,140,126,.55)] outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        style={{ background: `linear-gradient(135deg, ${WA_GREEN}, #128C7E)` }}
      >
        <WhatsappGlyph />
      </a>
    );
  }

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[var(--radius-lg,14px)] border p-3",
      )}
      style={{
        /*
         * Two layers, and the order is the whole fix.
         *
         * This used to be a single gradient mixed into `--surface-card`, which
         * is an OPAQUE colour in both themes (#ffffff / #0d1b2a). An opaque
         * fill makes `backdrop-blur` a no-op — there is nothing to see through.
         * Dark mode got away with it because a near-black card on a near-black
         * sidebar reads as glass anyway; in light mode it was flat white on
         * near-white, so the effect simply wasn't there.
         *
         * Now the tint is a TRANSLUCENT wash sitting on `--glass-bg-strong`,
         * the same token `.cs-glass` uses. The blur has something to blur, the
         * sidebar gradient shows through, and `--shadow-glass` adds the inset
         * top highlight that is what actually sells glass on a light surface.
         */
        background: `linear-gradient(150deg, color-mix(in srgb, ${WA_GREEN} 14%, transparent) 0%, color-mix(in srgb, ${WA_GREEN} 4%, transparent) 100%), var(--glass-bg-strong)`,
        WebkitBackdropFilter: "var(--glass-blur)",
        backdropFilter: "var(--glass-blur)",
        borderColor: `color-mix(in srgb, ${WA_GREEN} 22%, var(--glass-border))`,
        boxShadow: "var(--shadow-glass)",
      }}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full"
          style={{
            background: `color-mix(in srgb, ${WA_GREEN} 14%, transparent)`,
            color: `color-mix(in srgb, ${WA_GREEN} 78%, var(--text-heading))`,
          }}
        >
          <HeadsetGlyph size={17} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[.06em] text-[var(--text-faint)]">
            <PhoneGlyph size={11} />
            {t("shell.contactWhatsapp")}
          </span>
          <span
            dir="ltr"
            className="truncate font-mono text-[12px] font-bold text-[var(--text-heading)]"
          >
            {waDisplay}
          </span>
        </span>
      </div>

      <a
        href={waHref}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-md)] py-[7px] text-[12.5px] font-bold text-white shadow-[0_2px_8px_-4px_rgba(18,140,126,.55)] outline-none transition-transform hover:scale-[1.02] focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        style={{ background: `linear-gradient(135deg, ${WA_GREEN}, #128C7E)` }}
      >
        <WhatsappGlyph size={14} />
        {label}
      </a>
    </div>
  );
}
