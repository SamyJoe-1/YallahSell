import fs from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";

/**
 * Shared Open Graph card for the storefront.
 *
 * Product pages do NOT use this — they set `openGraph.images` to the actual
 * product photo, which converts better than any generated card. This covers
 * everything else: the homepage, /all-products, and the category, country and
 * collection landing pages, which had no share image at all.
 *
 * Deliberately a near-copy of the marketing site's card rather than a shared
 * package: the two apps deploy independently and a shared UI package between
 * them does not exist yet. Duplication of ~100 lines is the cheaper mistake
 * than inventing a workspace to hold it.
 *
 * Satori, not a browser — every element needs an explicit `display`, and
 * `gap` on block layout is ignored.
 */

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

let logoCache: string | null | undefined;
function logoDataUri(): string | null {
  if (logoCache !== undefined) return logoCache;
  try {
    const file = path.join(process.cwd(), "public", "brand", "logo-horizontal-dark.png");
    logoCache = `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`;
  } catch {
    // Degrade to a text card. An OG route that throws is worse than no card.
    logoCache = null;
  }
  return logoCache;
}

export interface OgCardProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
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
          <div style={{ display: "flex" }}>Sourcing · Dropshipping · Fulfillment · COD</div>
          <div style={{ display: "flex", color: "#eef3f7", fontWeight: 600 }}>{domain}</div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}

export function ogClamp(text: string, max = 120): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}
