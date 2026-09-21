"use client";

import * as React from "react";
import { Spinner } from "@/components/ui/Modal";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  disconnectGoogleAccount,
  fetchGoogleAccounts,
  getGoogleAuthorizeUrl,
  type GoogleAccount,
} from "@/lib/api/google";

/**
 * Pick the Google account a sheet connection reads through (048, reworked 053).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE FLOW, AND WHY IT IS A NEW TAB
 * ─────────────────────────────────────────────────────────────────────────────
 * Consent used to navigate THIS tab to Google and back — which threw away every
 * unsaved field on the wizard. Now "Sign in with Google" opens Google in a new
 * tab and this component shows a waiting state. The API callback lands on
 * `/google-linked`, which pings us over a same-origin `BroadcastChannel` (plus
 * a `localStorage` write as a backup) and closes itself. We also poll the
 * account list on a timer so a missed message still resolves. Nothing here
 * unmounts the wizard.
 *
 * If the browser blocks the popup we fall back to the old same-tab redirect.
 *
 * The parent owns the selected id — it goes into the save payload as
 * `googleAccountId`.
 */

const CHANNEL = "clickshare-google-oauth";
const STORAGE_KEY = "clickshare:google-oauth";
const WAIT_TIMEOUT_MS = 3 * 60_000;
const POLL_MS = 3_000;

export function GoogleAccountPicker({
  value,
  onChange,
  returnTo,
  testButton,
}: {
  value: string;
  onChange: (id: string) => void;
  /** Where Google should send the browser back to IF the popup is blocked. */
  returnTo: string;
  /** Optional test button to render beside "Use another Google account". */
  testButton?: React.ReactNode;
}) {
  const [accounts, setAccounts] = React.useState<GoogleAccount[] | null>(null);
  const [waiting, setWaiting] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const reload = React.useCallback(
    () =>
      fetchGoogleAccounts()
        .then((rows) => {
          setAccounts(rows);
          return rows;
        })
        .catch(() => {
          setAccounts([]);
          return [] as GoogleAccount[];
        }),
    [],
  );

  React.useEffect(() => {
    void reload().then((rows) => {
      // Auto-select the first account if available and nothing is selected yet
      if (rows.length > 0 && !value) {
        onChange(rows[0].id);
      }
    });
  }, [reload, value, onChange]);

  // Same-tab fallback (popup was blocked): `/google-linked` bounces back here
  // with `?google=connected&account=…`. IMPORTANT: this component does NOT
  // read those params itself — `IntegrationWizard`'s `useGoogleCallbackToast`
  // call is the single authoritative reader (it fires on the wizard's very
  // first mount, before this picker exists, and strips the URL right after).
  // A duplicate read here would always find nothing and silently look like it
  // worked while doing nothing — see the fix note in `useGoogleCallbackToast`
  // for the bug this used to cause (account visibly connected, never selected,
  // Save refusing with a stale "link an account" error).

  /**
   * While waiting for the new tab: listen on the channel + storage, and poll
   * the list. Any of the three resolving stops the wait and selects the new
   * account. A hard timeout gives up so the widget cannot hang forever.
   */
  React.useEffect(() => {
    if (!waiting) return;

    let done = false;
    const finish = async (accountId?: string, status?: string): Promise<void> => {
      if (done) return;
      done = true;
      setWaiting(false);
      if (status === "denied") {
        notify.info("Google connection cancelled.");
        return;
      }
      if (status === "error") {
        notify.error("Could not connect the Google account. Try again.");
        return;
      }
      const rows = await reload();
      const picked =
        (accountId && rows.find((r) => r.id === accountId)?.id) ||
        rows[0]?.id ||
        "";
      if (picked) {
        onChange(picked);
        const email = rows.find((r) => r.id === picked)?.email;
        notify.success(email ? `Connected ${email}.` : "Google account connected.");
      }
    };

    const onMessage = (e: MessageEvent): void => {
      const d = e.data as { account?: string; status?: string } | null;
      if (d && typeof d === "object" && "status" in d) {
        void finish(d.account || undefined, d.status);
      }
    };
    const onStorage = (e: StorageEvent): void => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const d = JSON.parse(e.newValue) as { account?: string; status?: string };
        void finish(d.account || undefined, d.status);
      } catch {
        /* ignore a malformed ping — the poll below still covers it */
      }
    };

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(CHANNEL);
      bc.addEventListener("message", onMessage);
    } catch {
      /* unsupported — storage + poll remain */
    }
    window.addEventListener("storage", onStorage);

    const poll = window.setInterval(() => {
      void fetchGoogleAccounts()
        .then((rows) => {
          const known = new Set((accounts ?? []).map((a) => a.id));
          const fresh = rows.find((r) => !known.has(r.id));
          if (fresh) void finish(fresh.id, "connected");
        })
        .catch(() => undefined);
    }, POLL_MS);

    const timeout = window.setTimeout(() => {
      if (done) return;
      done = true;
      setWaiting(false);
      notify.info(
        "Still waiting on Google. Finish in the other tab, then reopen this picker.",
      );
    }, WAIT_TIMEOUT_MS);

    return () => {
      bc?.removeEventListener("message", onMessage);
      bc?.close();
      window.removeEventListener("storage", onStorage);
      window.clearInterval(poll);
      window.clearTimeout(timeout);
    };
  }, [waiting, accounts, onChange, reload]);

  const connect = async (): Promise<void> => {
    try {
      const url = await getGoogleAuthorizeUrl(returnTo);
      const tab = window.open(url, "_blank", "noopener=false");
      if (!tab) {
        // Popup blocked — the classic same-tab flow still works, it just costs
        // the form state. `/google-linked` will bounce back with `?google=`.
        notify.info("Allow pop-ups for a smoother connect. Redirecting…");
        window.location.assign(url);
        return;
      }
      setWaiting(true);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    }
  };

  const drop = async (id: string): Promise<void> => {
    setBusyId(id);
    try {
      await disconnectGoogleAccount(id);
      if (value === id) onChange("");
      await reload();
      notify.success("Google account disconnected.");
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
        Google account <span className="text-[var(--danger)]">*</span>
      </span>

      {accounts === null ? (
        <div className="flex h-10 items-center gap-2 text-sm text-[var(--text-body)]">
          <Spinner /> Loading…
        </div>
      ) : waiting ? (
        <WaitingCard onCancel={() => setWaiting(false)} />
      ) : accounts.length === 0 ? (
        <GoogleButton onClick={() => void connect()} label="Sign in with Google" />
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            {accounts.map((a) => {
              const active = a.id === value;
              return (
                <div key={a.id} style={{ maxWidth: "360px" }} className="w-full sm:w-auto">
                  <div
                    className={`flex items-center gap-3 rounded-lg border px-3 py-2 transition ${
                      active
                        ? "border-emerald-500 bg-emerald-50 dark:border-emerald-600 dark:bg-emerald-950/20"
                        : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onChange(a.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      aria-pressed={active}
                    >
                      <GoogleGlyph className="h-5 w-5 shrink-0" />
                      <span className="min-w-0 flex-1 truncate text-sm">
                        {a.email}
                      </span>
                      <span
                        className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border ${
                          active
                            ? "border-emerald-500 bg-emerald-500 text-white"
                            : "border-[var(--border)]"
                        }`}
                        aria-hidden
                      >
                        {active ? (
                          <svg width="10" height="10" viewBox="0 0 20 20" fill="currentColor">
                            <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 10a1 1 0 1 1 1.4-1.4l3.1 3.1 6.8-6.8a1 1 0 0 1 1.4 0Z" />
                          </svg>
                        ) : null}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void drop(a.id)}
                      disabled={busyId === a.id}
                      className="shrink-0 text-xs text-[var(--text-body)] underline hover:text-[var(--danger)] disabled:opacity-40"
                    >
                      {busyId === a.id ? "…" : "Disconnect"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void connect()}
              className="text-sm text-primary-600 underline hover:text-primary-500 dark:text-primary-300"
            >
              Use another Google account
            </button>
            {testButton}
          </div>
        </>
      )}
    </div>
  );
}

/* ── The branded button ──────────────────────────────────────────────────── */

function GoogleButton({
  onClick,
  label,
}: {
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-10 w-full items-center justify-center gap-3 rounded-lg border border-[#dadce0] bg-white px-4 text-sm font-medium text-[#3c4043] shadow-sm transition hover:bg-[#f8faff] hover:shadow sm:w-auto"
    >
      <GoogleGlyph className="h-[18px] w-[18px]" />
      {label}
    </button>
  );
}

/** Google's four-colour "G". Inlined — no external asset (CSP + offline). */
function GoogleGlyph({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

function WaitingCard({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5">
      <Spinner />
      <span className="flex-1 text-sm text-[var(--text-body)]">
        Waiting for Google… finish signing in on the other tab. This updates
        automatically.
      </span>
      <button
        type="button"
        onClick={onCancel}
        className="text-xs text-[var(--text-body)] underline hover:text-[var(--text)]"
      >
        Cancel
      </button>
    </div>
  );
}
