/**
 * Cross-property client preferences — theme (`cs-theme`) and UI locale
 * (`cs-locale`).
 *
 * These are stored in a COOKIE, not `localStorage`. `localStorage` is isolated
 * per origin, so the dashboard and the catalog only ever "shared" a preference
 * when they happened to be served from the exact same origin. A cookie scoped
 * to the shared parent domain is read by both, and — unlike `localStorage` —
 * cookies are not partitioned by port, so it also works across two dev servers
 * on `localhost`.
 *
 * `localStorage` is still written as a mirror: existing code paths that read it
 * keep working, and the value survives a browser that drops the cookie.
 *
 * Deployment:
 *   - Sibling subdomains in prod (app.example.com + catalog.example.com):
 *     set `NEXT_PUBLIC_PREFS_COOKIE_DOMAIN=.example.com` in BOTH apps.
 *   - Same origin, or `localhost` dev on different ports: leave it unset; the
 *     cookie is written host-only and is still shared.
 *   - Genuinely different registrable domains: cookies cannot be shared —
 *     hand the preference over in the first cross-domain link's query string.
 */

const COOKIE_DOMAIN = process.env.NEXT_PUBLIC_PREFS_COOKIE_DOMAIN?.trim() || null;
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

function escapeForRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Reads a shared preference: cookie first (the cross-property source of
 * truth), then the `localStorage` mirror. Returns `null` when neither has it
 * or storage is unavailable.
 */
export function readClientPref(name: string): string | null {
  if (typeof document !== "undefined" && document.cookie) {
    const match = document.cookie.match(
      new RegExp("(?:^|; )" + escapeForRegExp(name) + "=([^;]*)"),
    );
    if (match) {
      try {
        return decodeURIComponent(match[1]);
      } catch {
        return match[1];
      }
    }
  }
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
}

/**
 * Writes a shared preference to both the cookie and the `localStorage` mirror.
 * Every failure mode is swallowed — a blocked cookie or a full quota must
 * never break a theme or language toggle.
 */
export function writeClientPref(name: string, value: string): void {
  try {
    let cookie =
      `${name}=${encodeURIComponent(value)}` +
      `; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
    if (COOKIE_DOMAIN) cookie += `; domain=${COOKIE_DOMAIN}`;
    if (typeof location !== "undefined" && location.protocol === "https:") {
      cookie += "; secure";
    }
    document.cookie = cookie;
  } catch {
    /* cookies blocked — the localStorage mirror below still applies */
  }
  try {
    localStorage.setItem(name, value);
  } catch {
    /* storage unavailable (private mode / quota) — cookie above still applies */
  }
}
