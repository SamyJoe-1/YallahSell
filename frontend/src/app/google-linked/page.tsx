"use client";

import * as React from "react";

/**
 * The Google OAuth landing tab (053).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THIS PAGE EXISTS
 * ─────────────────────────────────────────────────────────────────────────────
 * The old flow navigated the WIZARD tab to Google and back, so returning from
 * consent dropped every unsaved field on the form. Now "Connect" opens Google
 * in a NEW tab; the API callback redirects THAT tab here. This page tells the
 * wizard tab it is done — via `BroadcastChannel` and a `localStorage` ping,
 * both same-origin — then closes itself. The wizard never unmounts.
 *
 * FALLBACK: if the popup was blocked and Google opened in the same tab, there
 * is no opener to message and `window.close()` is refused. After a short beat
 * this redirects back to the form with the legacy `?google=` flag so
 * `useGoogleCallbackToast` still shows the outcome.
 */

const CHANNEL = "clickshare-google-oauth";
const STORAGE_KEY = "clickshare:google-oauth";

export default function GoogleLinkedPage() {
  const [closable, setClosable] = React.useState(true);

  React.useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const payload = {
      status: p.get("status") ?? "error",
      account: p.get("account") ?? "",
      email: p.get("email") ?? "",
      t: Date.now(),
    };

    // 1. Tell the opener tab, two ways — whichever it is listening on.
    try {
      const bc = new BroadcastChannel(CHANNEL);
      bc.postMessage(payload);
      bc.close();
    } catch {
      /* BroadcastChannel unsupported — the storage ping below still fires. */
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      /* private mode / storage disabled — fallback redirect still covers it. */
    }

    // 2. Close this tab. Succeeds only for a script-opened popup.
    window.close();

    // 3. Still here ⇒ same-tab fallback. Bounce to the form with the old flag.
    const timer = window.setTimeout(() => {
      setClosable(false);
      const returnTo = p.get("returnTo") || "/integrations";
      const url = new URL(returnTo, window.location.origin);
      url.searchParams.set("google", payload.status);
      if (payload.account) url.searchParams.set("account", payload.account);
      if (payload.email) url.searchParams.set("email", payload.email);
      window.location.replace(url.toString());
    }, 1200);

    return () => window.clearTimeout(timer);
  }, []);

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: "2rem",
        fontFamily:
          "system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif",
        background: "#f7f7f5",
        color: "#1f2933",
      }}
    >
      <div
        style={{
          maxWidth: 380,
          textAlign: "center",
          background: "#fff",
          border: "1px solid #e4e4e7",
          borderRadius: 16,
          padding: "2rem 1.75rem",
          boxShadow: "0 10px 30px rgba(0,0,0,0.06)",
        }}
      >
        <div style={{ fontSize: 32, lineHeight: 1 }}>✓</div>
        <h1 style={{ fontSize: 18, margin: "0.75rem 0 0.35rem" }}>
          Google account linked
        </h1>
        <p style={{ fontSize: 14, color: "#52606d", margin: 0 }}>
          {closable
            ? "You can close this tab — the integration form has already updated."
            : "Taking you back to the integration form…"}
        </p>
      </div>
    </main>
  );
}
