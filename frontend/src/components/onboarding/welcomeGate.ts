/**
 * Decides — with ZERO network requests — whether the first-run welcome shows.
 *
 * Everything it needs is already in memory: the shell's single `me()` call
 * returns `id`, `roleKey` and `createdAt`. The "seen" flag lives in
 * localStorage, keyed by user id, so:
 *  - the same person never sees it twice on this device (written on SHOW, not
 *    on click — a refresh mid-modal must not bring it back);
 *  - two accounts sharing one browser each get their own welcome;
 *  - an OLD account opening the dashboard on a new device does not get a
 *    "welcome, new user" — the createdAt window filters it out.
 * A brand-new merchant who opens a second device inside the window will see it
 * once more there. That is the price of "no request"; making it strictly
 * once-per-account would need a server-side flag.
 *
 * `#welcome` in the URL forces it (preview/QA), ignoring role, age and flag.
 */
import type { AuthUser } from "@/lib/api/auth";

const KEY_PREFIX = "cs-welcome-seen:";
/** Only accounts younger than this are "new". */
const NEW_ACCOUNT_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

export function shouldShowWelcome(user: AuthUser | null): boolean {
  if (!user || typeof window === "undefined") return false;
  if (window.location.hash === "#welcome") return true;
  if (user.roleKey !== "merchant") return false;
  const created = Date.parse(user.createdAt);
  if (!Number.isFinite(created) || Date.now() - created > NEW_ACCOUNT_WINDOW_MS) return false;
  try {
    return localStorage.getItem(KEY_PREFIX + user.id) === null;
  } catch {
    // Storage blocked (private mode / policy): never nag on every page load.
    return false;
  }
}

export function markWelcomeSeen(userId: string): void {
  try {
    localStorage.setItem(KEY_PREFIX + userId, String(Date.now()));
  } catch {
    /* ignore — see shouldShowWelcome */
  }
}
