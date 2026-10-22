/**
 * 088 — origins allowed to drive (and frame) the store editor's live preview:
 * the dashboard. `NEXT_PUBLIC_MAIN_URL` is the dashboard origin this app
 * already links to (see `lib/site.ts`); `STORE_PREVIEW_ORIGINS` adds more,
 * comma-separated (a staging dashboard, say). Read on the server only.
 */
export function storePreviewOrigins(): string[] {
  const raw = [process.env.NEXT_PUBLIC_MAIN_URL ?? "http://localhost:3000", process.env.STORE_PREVIEW_ORIGINS ?? ""]
    .join(",")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const out = new Set<string>();
  for (const r of raw) {
    try {
      out.add(new URL(r).origin);
    } catch {
      // not a URL — ignored rather than trusted
    }
  }
  return [...out];
}
