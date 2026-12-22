/**
 * "Products of the year" pop-up: at most once every 3 hours per browser.
 *
 * One timestamp in localStorage, written when the pop-up is SHOWN (a refresh
 * while it is open must not replay it). The public home page and the dashboard
 * are the same origin, so seeing it on one keeps the other quiet too.
 *
 * `#new-year` in the URL forces it (preview/QA), ignoring the timestamp.
 */
const KEY = "cs-year-popup-at";
const QUIET_MS = 3 * 60 * 60 * 1000;

export function yearPopupDue(): boolean {
  if (window.location.hash === "#new-year") return true;
  try {
    const age = Date.now() - Number(localStorage.getItem(KEY) ?? 0);
    // A negative age is a clock that was moved back: show it, don't wait for years.
    return !(age >= 0 && age < QUIET_MS);
  } catch {
    // Storage blocked: never nag on every page load.
    return false;
  }
}

export function markYearPopupSeen(): void {
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* ignore — see yearPopupDue */
  }
}
