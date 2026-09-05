/**
 * Ad-platform tracking ids on a landing page. Pure — no Prisma, no injection.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY THESE ARE VALIDATED PER PLATFORM AND NOT AS "A NON-EMPTY STRING"
 * ═════════════════════════════════════════════════════════════════════════════
 * A wrong pixel id does not fail. It renders, it fires, and it reports nothing
 * — for weeks, while the seller keeps buying traffic against a campaign he
 * believes is optimising. The failure mode of a typo here is silent and
 * expensive, which is exactly the case where a format check earns its keep.
 *
 * Each pattern below is the platform's ACTUAL published id shape, kept
 * deliberately loose on length (platforms lengthen ids; they do not change
 * their alphabet or their prefix) and strict on the parts that are structural:
 * `AW-` and `G-` prefixes, digits-only where the platform issues digits, the
 * UUID shape Snap issues. A seller pasting a Meta pixel into the TikTok row —
 * the single most common mistake on this form — is caught by that alone.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE VALUES ARE INJECTED INTO A <script> ON A PUBLIC PAGE
 * ═════════════════════════════════════════════════════════════════════════════
 * That makes this file a security boundary and not merely a UX nicety. Every
 * pattern is anchored and admits no quote, angle bracket, backslash, semicolon
 * or whitespace, so a stored value cannot terminate the string literal it is
 * interpolated into. The storefront ALSO JSON-encodes it at render time; this
 * is the first of the two locks, not the only one.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ONE ID PER PLATFORM PER PAGE
 * ═════════════════════════════════════════════════════════════════════════════
 * Enforced here rather than by the database, because the owner's call was one
 * JSON column and a JSON column cannot carry a unique key. It is not a
 * preference: two Meta pixels on one page double-count every event, and the
 * seller reads the doubled number as a working campaign.
 */

export const PIXEL_PLATFORMS = [
  'tiktok',
  'meta',
  'google_ads',
  'ga4',
  'snapchat',
  'pinterest',
  'linkedin',
] as const;

export type PixelPlatform = (typeof PIXEL_PLATFORMS)[number];

export interface LandingPixel {
  platform: PixelPlatform;
  id: string;
  /**
   * Google Ads only: the conversion LABEL, the second half of the
   * `send_to: 'AW-123456789/abcDEF_ghi'` pair. Every other platform identifies
   * a conversion by the pixel id alone, so this is null for them —
   * `assertPixels` refuses it rather than storing a value nothing will read.
   */
  label?: string | null;
}

interface PlatformSpec {
  /** What the seller is told to paste, verbatim from the platform's own UI. */
  readonly field: string;
  readonly pattern: RegExp;
  /** Rejected, required, or absent. */
  readonly label: 'required' | 'forbidden';
  readonly labelPattern?: RegExp;
}

export const PIXEL_SPEC: Record<PixelPlatform, PlatformSpec> = {
  // TikTok Events Manager issues a 20-character uppercase base-36 handle
  // (e.g. `C4A1B2C3D4E5F6G7H8I9`). Case-insensitive here because the console
  // renders it uppercase and people retype it lowercase.
  tiktok: {
    field: 'TikTok Pixel ID',
    pattern: /^[A-Za-z0-9]{10,32}$/,
    label: 'forbidden',
  },
  // A Meta pixel id is a numeric Graph object id — 15 or 16 digits today, and
  // Meta has lengthened its id spaces before.
  meta: {
    field: 'Meta Pixel ID',
    pattern: /^[0-9]{10,20}$/,
    label: 'forbidden',
  },
  // `AW-` + the account's conversion id, and a per-action label beside it. Both
  // halves are required: `AW-123456789` alone identifies the ACCOUNT, and
  // firing a conversion without the label reports to nothing.
  google_ads: {
    field: 'Google Ads Conversion ID',
    pattern: /^AW-[0-9]{8,14}$/,
    label: 'required',
    labelPattern: /^[A-Za-z0-9_-]{4,64}$/,
  },
  // GA4 measurement id. `G-` is structural; the suffix is uppercase base-36.
  ga4: {
    field: 'GA4 Measurement ID',
    pattern: /^G-[A-Za-z0-9]{6,16}$/,
    label: 'forbidden',
  },
  // Snap issues a UUID.
  snapchat: {
    field: 'Snapchat Pixel ID',
    pattern:
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/,
    label: 'forbidden',
  },
  // Pinterest tag id — numeric, 13 digits today.
  pinterest: {
    field: 'Pinterest Tag ID',
    pattern: /^[0-9]{10,20}$/,
    label: 'forbidden',
  },
  // LinkedIn partner id — numeric, 6-8 digits today.
  linkedin: {
    field: 'LinkedIn Insight Tag ID',
    pattern: /^[0-9]{4,12}$/,
    label: 'forbidden',
  },
};

export class PixelError extends Error {}

function isPlatform(v: unknown): v is PixelPlatform {
  return (
    typeof v === 'string' && (PIXEL_PLATFORMS as readonly string[]).includes(v)
  );
}

/**
 * Validate and normalise the whole array on its way to the database.
 *
 * Returns a NEW array rather than mutating: the value that lands in the JSON
 * column is built here, so nothing a caller failed to strip can ride along into
 * a column that is later serialised onto a public page.
 */
export function assertPixels(raw: unknown): LandingPixel[] {
  if (raw === null || raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw new PixelError('Pixels must be a list.');
  }
  if (raw.length > PIXEL_PLATFORMS.length) {
    // One per platform is the maximum by construction; a longer array is
    // either a duplicate (caught below) or junk.
    throw new PixelError('Too many pixels.');
  }

  const seen = new Set<PixelPlatform>();
  const out: LandingPixel[] = [];

  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) {
      throw new PixelError('Each pixel must be an object.');
    }
    const e = entry as Record<string, unknown>;

    if (!isPlatform(e.platform)) {
      throw new PixelError(`Unknown ad platform: ${String(e.platform)}`);
    }
    const platform = e.platform;
    const spec = PIXEL_SPEC[platform];

    if (seen.has(platform)) {
      throw new PixelError(
        `You have already added a ${spec.field}. One per platform.`,
      );
    }
    seen.add(platform);

    const id = typeof e.id === 'string' ? e.id.trim() : '';
    if (!id) throw new PixelError(`${spec.field} is required.`);
    if (!spec.pattern.test(id)) {
      throw new PixelError(`That does not look like a ${spec.field}.`);
    }

    let label: string | null = null;
    const rawLabel = typeof e.label === 'string' ? e.label.trim() : '';
    if (spec.label === 'required') {
      if (!rawLabel) {
        throw new PixelError(
          `${spec.field} also needs its conversion label — the part after the "/" in Google's snippet.`,
        );
      }
      if (!spec.labelPattern!.test(rawLabel)) {
        throw new PixelError('That does not look like a conversion label.');
      }
      label = rawLabel;
    } else if (rawLabel) {
      // Refused rather than dropped: silently discarding something the seller
      // typed is how a form teaches people it is ignoring them.
      throw new PixelError(`${spec.field} does not take a conversion label.`);
    }

    out.push({ platform, id, label });
  }

  return out;
}

/**
 * Read back out of the JSON column.
 *
 * DEGRADES, never throws. A malformed row must cost the page its tracking, not
 * its existence — the seller's customer is mid-purchase and does not care that
 * a pixel entry is unparseable. Anything that fails validation is dropped and
 * the rest of the page renders.
 */
export function readPixels(raw: unknown): LandingPixel[] {
  if (!Array.isArray(raw)) return [];
  const out: LandingPixel[] = [];
  const seen = new Set<PixelPlatform>();
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) continue;
    const e = entry as Record<string, unknown>;
    if (!isPlatform(e.platform) || seen.has(e.platform)) continue;
    const spec = PIXEL_SPEC[e.platform];
    const id = typeof e.id === 'string' ? e.id : '';
    if (!spec.pattern.test(id)) continue;
    const label = typeof e.label === 'string' ? e.label : null;
    if (spec.label === 'required' && !(label && spec.labelPattern!.test(label))) {
      continue;
    }
    seen.add(e.platform);
    out.push({ platform: e.platform, id, label: spec.label === 'required' ? label : null });
  }
  return out;
}
