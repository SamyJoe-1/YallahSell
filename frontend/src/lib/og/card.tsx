import fs from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";

/**
 * The shared Open Graph card.
 *
 * ── Why this exists at all ──────────────────────────────────────────────────
 * Before this, no page on either property declared an OG image. Every share on
 * WhatsApp, X, LinkedIn and Facebook rendered a bare text row — on a Gulf COD
 * platform, where WhatsApp IS the distribution channel, that is the single
 * cheapest conversion loss on the site. It also costs nothing in SEO terms and
 * everything in click-through terms, which is why it is first.
 *
 * ── Why generated, not a static PNG ─────────────────────────────────────────
 * A static card would say the same thing on all fourteen pages. Generated
 * cards carry the page's own title, so a shared service page looks like that
 * service. Next caches the output per URL, so this renders once per page, not
 * once per share.
 *
 * ── Satori constraints ──────────────────────────────────────────────────────
 * `ImageResponse` renders through Satori, not a browser: no `gap` on block
 * layout, no `background-clip`, no external stylesheets, and every element
 * needs an explicit `display`. Keep this file boring — it is the one place
 * where "it looks fine in dev" does not transfer.
 */

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

/**
 * Read once per process, not per request. `readFileSync` at module scope would
 * run during the build's module graph pass too; lazily caching keeps the cost
 * on the first card and off every other route that imports this file.
 */
let logoCache: string | null | undefined;
function logoDataUri(): string | null {
  if (logoCache !== undefined) return logoCache;
  try {
    const file = path.join(process.cwd(), "public", "brand", "logo-horizontal-dark.png");
    logoCache = `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`;
  } catch {
    // A missing brand asset must degrade to a text-only card, never throw:
    // an OG route that 500s makes the share preview WORSE than having none.
    logoCache = null;
  }
  return logoCache;
}

export interface OgCardProps {
  /** The line that does the work. Keep it under ~70 chars or it wraps to three. */
  title: string;
  /** Optional supporting line. Trimmed hard — this is a thumbnail, not a page. */
  subtitle?: string;
  /** Small label above the title (section, category, service name). */
  eyebrow?: string;
  /** Bottom-right domain label. */
  domain: string;
}

export function ogCard({ title, subtitle, eyebrow, domain }: OgCardProps) {
  const logo = logoDataUri();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          backgroundColor: "#0b0f14",
          backgroundImage:
            "radial-gradient(900px 500px at 8% -10%, rgba(37,99,255,0.42), transparent 70%), radial-gradient(700px 460px at 100% 110%, rgba(250,156,27,0.28), transparent 65%)",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center" }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" height={52} style={{ objectFit: "contain" }} />
          ) : (
            <div style={{ display: "flex", fontSize: 38, fontWeight: 700, color: "#eef3f7" }}>
              YallahSell
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          {eyebrow ? (
            <div
              style={{
                display: "flex",
                fontSize: 26,
                fontWeight: 600,
                letterSpacing: 2,
                textTransform: "uppercase",
                color: "#ffb642",
                marginBottom: 18,
              }}
            >
              {eyebrow}
            </div>
          ) : null}
          <div
            style={{
              display: "flex",
              fontSize: 62,
              fontWeight: 800,
              lineHeight: 1.12,
              color: "#ffffff",
              maxWidth: 980,
            }}
          >
            {title}
          </div>
          {subtitle ? (
            <div
              style={{
                display: "flex",
                fontSize: 30,
                lineHeight: 1.35,
                color: "#9fb0c0",
                marginTop: 22,
                maxWidth: 940,
              }}
            >
              {subtitle}
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 24,
            color: "#7d8fa1",
          }}
        >
          <div style={{ display: "flex" }}>Saudi Arabia · UAE · Kuwait · Qatar · Bahrain · Oman</div>
          <div style={{ display: "flex", color: "#eef3f7", fontWeight: 600 }}>{domain}</div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}

/** Cut a description to one readable line without slicing mid-word. */
export function ogClamp(text: string, max = 120): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/**
 * Homepage share card — deliberately not `ogCard`.
 *
 * Every other route gets the generic title/subtitle card; the homepage is the
 * one link that gets shared cold (WhatsApp, DMs), so it mirrors the actual
 * hero section (badge, headline, CTAs, flag row, video thumbnail) instead of
 * a plain text slab — a recognizable screenshot converts better than a
 * generic dark card.
 */
const FLAG_CODES = ["sa", "ae", "kw", "qa", "bh", "om"] as const;

/** Play triangle — inline SVG data URI (Satori's CSS border-triangle trick renders as a solid box, not a triangle). */
const PLAY_TRIANGLE =
  "data:image/svg+xml;base64," +
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 2 L22 12 L4 22 Z" fill="#161a20"/></svg>',
  ).toString("base64");

const fileCache = new Map<string, string | null>();
function fileDataUri(relPath: string, mime: string): string | null {
  if (fileCache.has(relPath)) return fileCache.get(relPath) ?? null;
  let uri: string | null;
  try {
    const file = path.join(process.cwd(), "public", relPath);
    uri = `data:${mime};base64,${fs.readFileSync(file).toString("base64")}`;
  } catch {
    uri = null;
  }
  fileCache.set(relPath, uri);
  return uri;
}

export interface HeroOgCardProps {
  badge: string;
  title: string;
  titleAccent: string;
  subtitle: string;
  ctaPrimary: string;
  ctaSecondary: string;
  statSupport: { value: string; label: string };
  statSellers: { value: string; label: string };
}

export function heroOgCard({
  badge,
  title,
  titleAccent,
  subtitle,
  ctaPrimary,
  ctaSecondary,
  statSupport,
  statSellers,
}: HeroOgCardProps) {
  const logo = logoDataUri();
  const poster = fileDataUri("hero_thumb.jpg", "image/jpeg");
  const flags = FLAG_CODES.map((code) => fileDataUri(`flags/${code}.svg`, "image/svg+xml"));

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: "56px 64px",
          backgroundColor: "#0b0f14",
          backgroundImage:
            "radial-gradient(900px 500px at 8% -10%, rgba(37,99,255,0.42), transparent 70%), radial-gradient(700px 460px at 100% 110%, rgba(250,156,27,0.28), transparent 65%)",
          fontFamily: "sans-serif",
        }}
      >
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" height={34} style={{ objectFit: "contain" }} />
        ) : (
          <div style={{ display: "flex", fontSize: 28, fontWeight: 700, color: "#eef3f7" }}>
            YallahSell
          </div>
        )}

        <div style={{ display: "flex", flex: 1, alignItems: "center", marginTop: 20 }}>
          {/* Copy column */}
          <div style={{ display: "flex", flexDirection: "column", width: 640 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                alignSelf: "flex-start",
                padding: "8px 16px",
                borderRadius: 999,
                backgroundColor: "rgba(37,99,255,0.16)",
                border: "1px solid rgba(96,150,255,0.45)",
                fontSize: 14,
                fontWeight: 700,
                letterSpacing: 1,
                textTransform: "uppercase",
                color: "#9dbcff",
              }}
            >
              {badge}
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                marginTop: 22,
                fontSize: 52,
                fontWeight: 800,
                lineHeight: 1.1,
                color: "#ffffff",
              }}
            >
              <span style={{ display: "flex" }}>{title}</span>
              <span style={{ display: "flex", color: "#ffb642" }}>{titleAccent}</span>
            </div>

            <div
              style={{
                display: "flex",
                marginTop: 18,
                fontSize: 21,
                lineHeight: 1.4,
                color: "#9fb0c0",
                maxWidth: 560,
              }}
            >
              {subtitle}
            </div>

            <div style={{ display: "flex", gap: 14, marginTop: 26 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  backgroundColor: "#ffb642",
                  color: "#161a20",
                  borderRadius: 12,
                  padding: "14px 24px",
                  fontSize: 19,
                  fontWeight: 800,
                }}
              >
                {ctaPrimary} →
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  border: "1px solid rgba(255,255,255,0.25)",
                  color: "#eef3f7",
                  borderRadius: 12,
                  padding: "14px 24px",
                  fontSize: 19,
                  fontWeight: 700,
                }}
              >
                {ctaSecondary}
              </div>
            </div>

            <div style={{ display: "flex", gap: 8, marginTop: 26 }}>
              {flags.map((src, i) =>
                src ? (
                  <img
                    key={FLAG_CODES[i]}
                    src={src}
                    alt=""
                    width={38}
                    height={27}
                    style={{ borderRadius: 5, objectFit: "cover" }}
                  />
                ) : null,
              )}
            </div>
          </div>

          {/* Video card */}
          <div
            style={{
              display: "flex",
              position: "relative",
              width: 430,
              height: 400,
              marginLeft: "auto",
              borderRadius: 24,
              overflow: "hidden",
              border: "1px solid rgba(255,255,255,0.14)",
              ...(poster
                ? {
                    backgroundImage: `linear-gradient(to top, rgba(11,15,20,0.55), rgba(11,15,20,0.05)), url(${poster})`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                  }
                : { backgroundColor: "#151b24" }),
            }}
          >
            <div
              style={{
                display: "flex",
                position: "absolute",
                top: "42%",
                left: "42%",
                width: 76,
                height: 76,
                borderRadius: 999,
                backgroundColor: "#ffb642",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={PLAY_TRIANGLE} alt="" width={26} height={26} style={{ marginLeft: 4 }} />
            </div>

            <div
              style={{
                display: "flex",
                position: "absolute",
                top: 18,
                left: 18,
                alignItems: "center",
                gap: 8,
                padding: "8px 14px",
                borderRadius: 999,
                backgroundColor: "rgba(15,20,26,0.75)",
                border: "1px solid rgba(255,255,255,0.14)",
                fontSize: 15,
                fontWeight: 700,
                color: "#eef3f7",
              }}
            >
              {statSupport.value} {statSupport.label}
            </div>

            <div
              style={{
                display: "flex",
                position: "absolute",
                bottom: 18,
                right: 18,
                alignItems: "center",
                gap: 8,
                padding: "8px 14px",
                borderRadius: 999,
                backgroundColor: "rgba(15,20,26,0.75)",
                border: "1px solid rgba(255,255,255,0.14)",
                fontSize: 15,
                fontWeight: 700,
                color: "#eef3f7",
              }}
            >
              <span style={{ display: "flex", color: "#ffb642" }}>{statSellers.value}</span>
              {statSellers.label}
            </div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 20,
            color: "#7d8fa1",
          }}
        >
          <div style={{ display: "flex" }}>Saudi Arabia · UAE · Kuwait · Qatar · Bahrain · Oman</div>
          <div style={{ display: "flex", color: "#eef3f7", fontWeight: 600 }}>yallahsell.com</div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
