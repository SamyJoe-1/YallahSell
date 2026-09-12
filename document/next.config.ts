import type { NextConfig } from "next";

/**
 * The documentation site. No API, no database, no Redis — every page is
 * generated at build time from the typed content registry in `src/content`.
 * That is deliberate: docs are the one surface that must still be readable
 * when the platform it documents is down.
 */
const nextConfig: NextConfig = {
  // Self-contained server for the Docker image (same choice as the other two
  // Next apps in this repo).
  output: "standalone",

  images: {
    /*
      Next 16 requires an allowlist of quality values; anything not listed is
      silently coerced to the closest entry (and returns 400 if requested
      directly). Without 92 here every screenshot was quietly re-encoded at 75
      — which is fine for a photograph and not fine for a screenshot of a
      table, where it turns 11px column labels into grey mush.
    */
    qualities: [75, 92],
    /*
      The widths the optimizer is allowed to generate. The stock list jumps
      640 → 750 → 828 → 1080; the screenshots are displayed in a column that
      settles near 590px on a 1080p screen and near 760px on a wide one, so
      760 and 1180 are added to give each a variant that is close to its real
      size instead of one nearly twice as heavy.
    */
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384, 590, 760],
    deviceSizes: [640, 750, 828, 1080, 1180, 1920, 2048],
  },

  // `/` is handled by src/app/page.tsx, which reads the shared locale cookie
  // before redirecting — a static redirect here could not do that, and would
  // send an Arabic-speaking reader arriving from the dashboard to English.
};

export default nextConfig;
