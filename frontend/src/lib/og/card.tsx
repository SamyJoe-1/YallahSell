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
