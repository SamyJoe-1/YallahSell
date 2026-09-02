"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { redeemAccessLink } from "@/lib/api/auth";

/**
 * `/access/<token>` — redeem an Access Link minted from the Users list.
 *
 * The token IS the credential: on success the returned session is stored and
 * we hard-navigate to the dashboard so the whole app re-initialises as the
 * target user. Single-use + 5-minute expiry are enforced server-side; a
 * second visit (or a stale link) lands on the error state.
 *
 * Deliberately outside every route group — no shell, no auth guard, no locale
 * chrome. It runs once and leaves.
 */
export default function AccessLinkPage() {
  const params = useParams<{ token: string }>();
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  const [error, setError] = React.useState<string | null>(null);
  const ran = React.useRef(false);

  React.useEffect(() => {
    if (ran.current) return; // StrictMode double-invoke guard — the token is one-use.
    ran.current = true;

    if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
      setError("This access link is malformed.");
      return;
    }
    redeemAccessLink(token)
      .then(() => {
        // Hard navigation: drop all in-memory state, re-run the auth guard as
        // the new user.
        window.location.replace("/dashboard");
      })
      .catch((e: unknown) => {
        setError(
          e instanceof Error
            ? e.message
            : "This access link is invalid, already used, or expired.",
        );
      });
  }, [token]);

  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: "2rem",
        background: "var(--surface-page, #f6f7f9)",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 380,
          textAlign: "center",
          background: "var(--surface-card, #fff)",
          border: "1px solid var(--border-subtle, #e5e7eb)",
          borderRadius: 16,
          padding: "2rem 1.5rem",
          boxShadow: "0 8px 30px rgba(0,0,0,.06)",
        }}
      >
        {error === null ? (
          <>
            <div
              aria-hidden
              style={{
                width: 34,
                height: 34,
                margin: "0 auto 1rem",
                borderRadius: "50%",
                border: "3px solid var(--border-subtle, #e5e7eb)",
                borderTopColor: "var(--brand, #4f46e5)",
                animation: "spin 0.8s linear infinite",
              }}
            />
            <p style={{ margin: 0, fontWeight: 600 }}>Signing you in…</p>
            <style>{"@keyframes spin{to{transform:rotate(360deg)}}"}</style>
          </>
        ) : (
          <>
            <p style={{ margin: "0 0 .25rem", fontWeight: 700, fontSize: 16 }}>
              Link can’t be used
            </p>
            <p
              style={{
                margin: "0 0 1.25rem",
                color: "var(--text-muted, #6b7280)",
                fontSize: 13.5,
              }}
            >
              {error}
            </p>
            <Link
              href="/login"
              style={{
                display: "inline-block",
                padding: ".55rem 1rem",
                borderRadius: 10,
                fontSize: 13.5,
                fontWeight: 600,
                textDecoration: "none",
                color: "#fff",
                background: "var(--brand, #4f46e5)",
              }}
            >
              Go to sign in
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
