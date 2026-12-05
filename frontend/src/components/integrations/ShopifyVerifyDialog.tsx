"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Modal, Spinner } from "@/components/ui/Modal";
import {
  fetchIntegrationListenState,
  startIntegrationListen,
  stopIntegrationListen,
  type ListenError,
} from "@/lib/api/integrations";
import { friendlyMessage } from "@/lib/useResource";

const POLL_MS = 1500;

const ERRORS: Record<ListenError, string> = {
  token:
    "Refused: the webhook URL is not the latest one. Paste the URL you generated last into Shopify, then send the test again.",
  unsigned: "Refused: the request carried no Shopify signature. Use “Send test” inside Shopify.",
  secret:
    "Refused: the signing secret does not match. Copy it again from Shopify, close this window, fix the field and retry.",
  domain_missing: "Refused: the request did not name a Shopify store. Use “Send test” inside Shopify.",
  domain_taken: "Refused: this Shopify store is already connected to another account.",
};

/**
 * Waits up to 60 seconds for Shopify's test notification. Mounted only while
 * open, so every opening starts a fresh window.
 */
export function ShopifyVerifyDialog({
  id,
  onVerified,
  onTimeout,
  onClose,
}: {
  id: string;
  onVerified: () => void;
  onTimeout: () => void;
  onClose: () => void;
}) {
  const [seconds, setSeconds] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState<string | null>(null);
  // Fixed by the first server answer; later polls never move it, so the number cannot jump.
  const [deadline, setDeadline] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (deadline === null) return;
    const tick = (): void => setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 200);
    return () => window.clearInterval(timer);
  }, [deadline]);
  // Latest callbacks without restarting the window on every parent render.
  const done = React.useRef({ onVerified, onTimeout });
  React.useEffect(() => {
    done.current = { onVerified, onTimeout };
  });

  React.useEffect(() => {
    let alive = true;
    let timer: number | undefined;

    const handle = (s: Awaited<ReturnType<typeof startIntegrationListen>>): void => {
      if (!alive) return;
      if (s.state === "verified") return done.current.onVerified();
      if (s.state === "expired") return done.current.onTimeout();
      setDeadline((d) => d ?? Date.now() + s.secondsLeft * 1000);
      setError(s.error ? ERRORS[s.error] : null);
      timer = window.setTimeout(poll, POLL_MS);
    };
    const poll = (): void => {
      fetchIntegrationListenState(id).then(handle, () => {
        // A dropped poll is not a verdict: try again.
        if (alive) timer = window.setTimeout(poll, POLL_MS);
      });
    };

    startIntegrationListen(id).then(handle, (e) => {
      if (alive) setFailed(friendlyMessage(e).message);
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [id]);

  const cancel = (): void => {
    void stopIntegrationListen(id).catch(() => undefined);
    onClose();
  };

  return (
    <Modal
      open
      onClose={cancel}
      size="xl"
      centered
      title="Send a test from Shopify"
      description="In Shopify: Settings → Notifications → Webhooks. Press ⋯ next to your webhook (1), then “Send test” (2)."
      footer={
        <Button size="sm" variant="outline" onClick={cancel}>
          Cancel
        </Button>
      }
    >
      <div className="grid items-center gap-4 lg:grid-cols-[2fr_1fr]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/tutorials/shopify-send-test.png"
          alt="Shopify Webhooks page: open the three-dot menu next to the Order creation webhook, then choose Send test"
          width={1200}
          height={630}
          className="h-auto w-full rounded-xl border border-[var(--border)] bg-white"
        />
        <div className="flex flex-col items-center gap-3 text-center" role="status" aria-live="polite">
          {failed ? (
            <p className="text-sm text-[var(--danger)]">{failed}</p>
          ) : (
            <>
              <Spinner />
              <p className="text-sm font-semibold">Listening for your test…</p>
              <p className="text-3xl font-bold tabular-nums">{seconds === null ? "…" : `${seconds}s`}</p>
              {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
