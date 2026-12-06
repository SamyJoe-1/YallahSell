"use client";

import * as React from "react";
import { rememberLightfunnelsGrant } from "@/lib/lightfunnelsGrant";

/**
 * The Lightfunnels OAuth landing (136) — PUBLIC, because the redirect arrives before we know
 * whether the merchant is logged in. It only parks the opaque grant id and moves on to the
 * authenticated setup page; the dashboard shell sends them through login first if needed
 * (the login flow keeps no return URL, so the grant waits in localStorage — see
 * `lib/lightfunnelsGrant.ts`).
 */
export default function LightfunnelsConnectPage() {
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const grant = p.get("g");
    if (!grant) {
      setFailed(true);
      return;
    }
    rememberLightfunnelsGrant(grant);
    window.location.replace("/lightfunnels/setup");
  }, []);

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: "2rem",
        fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif",
        background: "#f7f7f5",
        color: "#1f2933",
      }}
    >
      <div style={{ maxWidth: 380, textAlign: "center" }}>
        {failed ? (
          <>
            <h1 style={{ fontSize: 18, margin: "0 0 0.4rem" }}>The install did not complete</h1>
            <p style={{ fontSize: 14, color: "#52606d", margin: 0 }}>
              Open YallahSell inside Lightfunnels and press Install again.
            </p>
          </>
        ) : (
          <p style={{ fontSize: 14, color: "#52606d", margin: 0 }}>Connecting your store…</p>
        )}
      </div>
    </main>
  );
}
