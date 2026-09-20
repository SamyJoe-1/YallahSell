"use client";

import * as React from "react";
import { notify } from "@/lib/notify";

/**
 * Reads the `?google=<outcome>` flag the OAuth callback (048) appends when it
 * bounces the browser back, shows one toast, and strips the query so a reload
 * does not repeat it. Mount it on any page the callback can land on.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY `onAccount` EXISTS (fixed 2026-09-20)
 * ─────────────────────────────────────────────────────────────────────────────
 * This hook used to strip `account` off the URL without reading it, on the
 * assumption that `GoogleAccountPicker`'s OWN same-tab-fallback effect (further
 * down the tree) would read it first. It never got the chance to: this hook is
 * called unconditionally at the TOP of `IntegrationWizard`, so its effect fires
 * on the very first commit — before `GoogleAccountPicker` even mounts (it is
 * gated behind step navigation on create, and behind the `loading` spinner on
 * edit). The params were gone by the time the picker looked for them, so a
 * same-tab (popup-blocked) reconnect left the just-linked account VISIBLE in
 * the list (the picker's own `reload()` still fetches it) but never SELECTED —
 * the wizard's `googleAccountId` state stayed empty, and Save refused with
 * "Link a Google account so the sheet can be read" even though the account was
 * plainly on screen. This is now the single authoritative reader of `account`;
 * callers that care about the linked id pass `onAccount` instead of re-reading
 * the URL themselves.
 */
export function useGoogleCallbackToast(onAccount?: (id: string) => void): void {
  React.useEffect(() => {
    const url = new URL(window.location.href);
    const flag = url.searchParams.get("google");
    if (!flag) return;

    const email = url.searchParams.get("email");
    const account = url.searchParams.get("account");
    if (flag === "connected") {
      notify.success(
        email ? `Connected ${email}.` : "Google account connected.",
      );
      if (account) onAccount?.(account);
    } else if (flag === "denied") {
      notify.info("Google connection cancelled.");
    } else {
      notify.error("Could not connect the Google account. Try again.");
    }

    for (const k of ["google", "email", "account"]) url.searchParams.delete(k);
    window.history.replaceState(
      null,
      "",
      url.pathname + (url.search ? url.search : "") + url.hash,
    );
    // `onAccount` is intentionally excluded from deps — this must run exactly
    // once per landing (on mount), the same as before; re-running it because a
    // parent re-created the callback would re-strip an already-stripped URL
    // (harmless) but could also re-fire `onAccount` unexpectedly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
