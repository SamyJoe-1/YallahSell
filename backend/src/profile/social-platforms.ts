/**
 * The social networks a profile may link to.
 *
 * ONE LIST, SERVER-SIDE, and it is the authority. `user_socials.platform` is a
 * VARCHAR rather than an ENUM precisely so this file can grow without a
 * migration — but that only holds if every write is checked against this set.
 * An unvalidated platform string is a stored-XSS vector wearing a data column:
 * it reaches the profile page as an icon key and, if it were free text, as
 * markup.
 *
 * `host` is the check that makes a link mean what it says. A row labelled
 * "instagram" pointing at an attacker's domain is a phishing link with a
 * trusted icon next to it, which is worse than no icon at all — so a platform
 * that declares hosts accepts URLs on those hosts and nothing else. `website`
 * declares none, because a personal site is by definition anywhere.
 */

export interface SocialPlatform {
  /** Stored in `user_socials.platform`. Lowercase, stable, never displayed raw. */
  key: string;
  /** What the profile page labels the icon with. */
  label: string;
  /**
   * Hostnames this platform's links must sit on, `www.` stripped before the
   * comparison. Empty = any host (personal websites).
   */
  hosts: readonly string[];
}

export const SOCIAL_PLATFORMS: readonly SocialPlatform[] = [
  { key: 'website', label: 'Website', hosts: [] },
  { key: 'facebook', label: 'Facebook', hosts: ['facebook.com', 'fb.com', 'm.facebook.com'] },
  { key: 'instagram', label: 'Instagram', hosts: ['instagram.com'] },
  { key: 'tiktok', label: 'TikTok', hosts: ['tiktok.com'] },
  // { key: 'snapchat', label: 'Snapchat', hosts: ['snapchat.com'] },
  { key: 'x', label: 'X', hosts: ['x.com', 'twitter.com'] },
  // { key: 'linkedin', label: 'LinkedIn', hosts: ['linkedin.com'] },
  { key: 'youtube', label: 'YouTube', hosts: ['youtube.com', 'youtu.be'] },
  { key: 'telegram', label: 'Telegram', hosts: ['t.me', 'telegram.me', 'telegram.org'] },
  { key: 'whatsapp', label: 'WhatsApp', hosts: ['wa.me', 'whatsapp.com', 'api.whatsapp.com'] },
] as const;

export const SOCIAL_PLATFORM_KEYS: readonly string[] = SOCIAL_PLATFORMS.map(
  (p) => p.key,
);

const BY_KEY = new Map(SOCIAL_PLATFORMS.map((p) => [p.key, p]));

export function findPlatform(key: string): SocialPlatform | undefined {
  return BY_KEY.get(key);
}

/**
 * Normalize a user-entered link, or explain why it is not one.
 *
 * Returns the URL to store, or a message safe to show the user. It is NOT a
 * formatting nicety — three of the checks are the security boundary:
 *
 *   • Scheme allow-list. `javascript:` and `data:` in an href are a one-click
 *     XSS, and they are what someone types into a "link" box on purpose.
 *   • Host match. See the note above `hosts`.
 *   • Length. The column is VARCHAR(255); a longer value would be silently
 *     truncated by MySQL in non-strict mode, storing a link that goes
 *     somewhere else entirely.
 *
 * A bare `instagram.com/foo` is upgraded to https rather than rejected — that
 * is what people paste, and refusing it teaches nothing.
 */
export function normalizeSocialUrl(
  platform: SocialPlatform,
  raw: string,
): { url: string } | { error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { error: 'Enter a link or leave it empty.' };

  // Prepend the scheme BEFORE parsing, never after: `new URL('javascript:x')`
  // parses fine, and a check that runs on the already-parsed value has to
  // remember to look at the protocol. Here anything schemeless becomes https,
  // and anything that already had a scheme is checked below.
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { error: 'That is not a valid link.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { error: 'Links must start with https://' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (platform.hosts.length > 0) {
    const ok = platform.hosts.some((h) => host === h || host.endsWith(`.${h}`));
    if (!ok) {
      // Pluralised rather than articled: "a Instagram" / "an TikTok" needs an
      // a/an rule that is wrong for half this list, and the plural needs none.
      return {
        error: `${platform.label} links must be on ${platform.hosts[0]}.`,
      };
    }
  }

  const url = parsed.toString();
  if (url.length > 255) return { error: 'That link is too long (255 max).' };
  return { url };
}
