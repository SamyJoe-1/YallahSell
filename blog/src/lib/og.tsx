import { ImageResponse } from "next/og";
import { getPost } from "./api";
import { type Locale, t } from "./i18n";

export const OG_SIZE = { width: 1200, height: 630 };

/**
 * Arabic needs a font that has Arabic glyphs — Satori's default doesn't.
 * Fetched once per server process from Google Fonts' CSS API (the TTF it
 * points to), then memoized. Failure degrades to Latin-only, never a 500.
 */
let fontPromise: Promise<ArrayBuffer | null> | null = null;
function tajawal(): Promise<ArrayBuffer | null> {
  fontPromise ??= (async () => {
    try {
      const css = await fetch("https://fonts.googleapis.com/css2?family=Tajawal:wght@700", {
        signal: AbortSignal.timeout(4000),
      }).then((r) => r.text());
      const url = /src:\s*url\(([^)]+)\)\s*format\('(?:truetype|opentype)'\)/.exec(css)?.[1];
      if (!url) return null;
      return await fetch(url, { signal: AbortSignal.timeout(4000) }).then((r) => r.arrayBuffer());
    } catch {
      return null;
    }
  })();
  return fontPromise;
}

/** 1200×630 share card: brand gradient, category, title, author. */
export async function ogImage(locale: Locale, slug: string): Promise<ImageResponse> {
  const { post } = await getPost(locale, slug).catch(() => ({ post: null }));
  const d = t(locale);
  const title = post?.title ?? d.brand;
  const font = locale === "ar" ? await tajawal() : null;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "radial-gradient(120% 120% at 0% 0%, #2563ff 0%, #1d3a87 45%, #070b16 100%)",
          color: "white",
          direction: locale === "ar" ? "rtl" : "ltr",
          fontFamily: font ? "Tajawal" : "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 30, opacity: 0.9 }}>
          <div style={{ width: 18, height: 18, borderRadius: 9, background: "#ffb642" }} />
          {d.brand}
          {post?.categoryName ? ` · ${post.categoryName}` : ""}
        </div>
        <div style={{ display: "flex", fontSize: title.length > 70 ? 56 : 68, fontWeight: 700, lineHeight: 1.15 }}>
          {title}
        </div>
        <div style={{ display: "flex", fontSize: 26, opacity: 0.75 }}>
          {post ? `${post.authorName} · ${d.minRead(post.readingMinutes)}` : d.tagline}
        </div>
      </div>
    ),
    { ...OG_SIZE, ...(font ? { fonts: [{ name: "Tajawal", data: font, weight: 700 as const }] } : {}) },
  );
}
