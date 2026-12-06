/**
 * The Lightfunnels install grant, carried across the login (136).
 *
 * The OAuth callback sends the browser to the public `/lightfunnels/connect?g=…`. A merchant who
 * is not logged in has to sign in first, and the login flow keeps no return URL — so the opaque
 * grant id waits here until the (authenticated) dashboard shell sends them on to the setup page.
 * The id is NOT a credential by itself: it only names a server-side grant that expires in 30 min
 * and can be spent once, by whoever is logged in when they finish setup.
 */
const KEY = "ys:lf-grant";
/** Matches the server's 30-minute grant lifetime. */
const TTL_MS = 30 * 60 * 1000;

export function rememberLightfunnelsGrant(grant: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ g: grant, t: Date.now() }));
  } catch {
    /* storage disabled — the setup page can still be opened with ?g= */
  }
}

/** The pending grant, or null if none / expired. */
export function pendingLightfunnelsGrant(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { g?: unknown; t?: unknown };
    if (typeof v.g !== "string" || typeof v.t !== "number" || Date.now() - v.t > TTL_MS) {
      localStorage.removeItem(KEY);
      return null;
    }
    return v.g;
  } catch {
    return null;
  }
}

export function clearLightfunnelsGrant(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
