/**
 * Default Open Graph image, as a metadata fragment to be SPREAD into any page
 * that exports its own `openGraph` block.
 *
 * Next merges metadata shallowly per segment: a page that declares `openGraph`
 * replaces the parent's entire object, and with it the image attached by
 * `app/opengraph-image.tsx`. Spreading this in is the pattern Next's docs
 * prescribe for sharing nested metadata fields.
 *
 * Pages with a BETTER image of their own — a product photo, a facet image —
 * should use that instead. This is the floor, not the default.
 */
const IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "YallahSell Products — winning products for dropshipping and sourcing",
};

/** Not `as const`: Next's `OpenGraph` type requires a mutable `OGImage[]`. */
export const OG_IMAGE = { images: [IMAGE] };
