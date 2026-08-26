/**
 * The default Open Graph image, as a metadata fragment to be SPREAD into every
 * page's `openGraph` (and `twitter`) block.
 *
 * ── Why this is necessary and not redundant ─────────────────────────────────
 * Next merges metadata SHALLOWLY, segment by segment. `app/opengraph-image.tsx`
 * attaches its image to the root segment's metadata — and any page that exports
 * its own `openGraph` object REPLACES that whole object, image included. So the
 * site-wide card silently applied to exactly the pages that declared no
 * openGraph of their own, which was none of the important ones.
 *
 * Spreading this in is the pattern Next's own docs prescribe for sharing nested
 * metadata fields across segments. A page with its own `opengraph-image` file in
 * its OWN segment (see `services/[slug]`) does not need it — a same-segment file
 * image survives the merge.
 *
 * The URL is relative on purpose: `metadataBase` in the root layout makes it
 * absolute, so this constant stays correct across localhost, staging and prod.
 */
const IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "YallahSell — sell across the Gulf, we handle the rest",
};

/**
 * Not `as const`: Next's `OpenGraph` type wants a MUTABLE `OGImage[]`, and a
 * readonly tuple is rejected at every spread site.
 */
export const OG_IMAGE = { images: [IMAGE] };

/** Twitter reads its own `images` key; same asset, different property name. */
export const TWITTER_IMAGE = { images: [IMAGE.url] };
