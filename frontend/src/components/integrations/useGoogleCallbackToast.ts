"use client";

import * as React from "react";
import { notify } from "@/lib/notify";

/**
 * Reads the `?google=<outcome>` flag the OAuth callback (048) appends when it
 * bounces the browser back, shows one toast, and strips the query so a reload
 * does not repeat it. Mount it on any page the callback can land on.
 */
export function useGoogleCallbackToast(): void {
  React.useEffect(() => {
    const url = new URL(window.location.href);
    const flag = url.searchParams.get("google");
    if (!flag) return;

    const email = url.searchParams.get("email");
    if (flag === "connected") {
      notify.success(
        email ? `Connected ${email}.` : "Google account connected.",
      );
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
  }, []);
}
