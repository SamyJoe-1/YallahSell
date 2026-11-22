"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Modal, Spinner } from "@/components/ui/Modal";
import { notify } from "@/lib/notify";
import { fetchUserFeeWaiver, setUserFeeWaiver } from "@/lib/api/admin-mutations";

/**
 * 122 — free-of-fees orders for ONE account: a small gift button (placed beside
 * the Roles label) that opens a small popup. Default OFF.
 *
 *   Enabled  — master switch for this account.
 *   Limit    — TOTAL free orders the account may get. Counted when an order is
 *              created (incl. bulk imports); used ones stay used.
 *   Left     — read-only: limit - used. The grant switches itself off at 0.
 */
export function FeeWaiverButton({ userId }: { userId: string }) {
  const [open, setOpen] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [enabled, setEnabled] = React.useState(false);
  const [limit, setLimit] = React.useState("0");
  const [left, setLeft] = React.useState(0);
  const [on, setOn] = React.useState(false); // saved state, for the button badge

  const apply = (w: { enabled: boolean; freeLeft: number; granted: number }): void => {
    setEnabled(w.enabled);
    setLimit(String(w.granted));
    setLeft(w.freeLeft);
    setOn(w.enabled);
  };

  // One small read on mount so the button's "on" dot is right before the popup is ever opened.
  React.useEffect(() => {
    let live = true;
    fetchUserFeeWaiver(userId)
      .then((w) => {
        if (live) setOn(w.enabled);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [userId]);

  React.useEffect(() => {
    if (!open) return;
    let live = true;
    setLoaded(false);
    fetchUserFeeWaiver(userId)
      .then((w) => {
        if (!live) return;
        apply(w);
        setLoaded(true);
      })
      .catch((e: unknown) => {
        if (live) notify.error(e instanceof Error ? e.message : "Could not load free-of-fees orders.");
      });
    return () => {
      live = false;
    };
  }, [open, userId]);

  const save = async (): Promise<void> => {
    if (!/^\d{1,7}$/.test(limit)) {
      notify.error("The limit must be a whole number.");
      return;
    }
    setBusy(true);
    try {
      apply(await setUserFeeWaiver(userId, enabled, Number(limit)));
      notify.success("Free-of-fees orders saved.");
      setOpen(false);
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Free-of-fees orders for this account"
        className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs font-medium normal-case tracking-normal text-[var(--text-body)] transition-colors hover:bg-[var(--surface-muted)]"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="8" width="18" height="4" rx="1" />
          <path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
          <path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5" />
        </svg>
        Free fees
        {on && <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-primary)]" aria-label="enabled" />}
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="sm"
        title="Free-of-fees orders"
        description="New orders from this account carry no fees until the limit is used. Off by default."
        loading={!loaded}
        busy={busy}
        footer={
          <>
            <Button size="sm" variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => void save()} disabled={busy || !loaded}>
              {busy && <Spinner />}
              Save
            </Button>
          </>
        }
      >
        <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <label className="flex items-center gap-2 pb-2.5">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 accent-[var(--color-primary)]"
            />
            <span className="text-sm font-medium text-[var(--text-strong)]">Enabled</span>
          </label>
          <label className="flex w-24 flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Limit</span>
            <input
              inputMode="numeric"
              maxLength={7}
              value={limit}
              onChange={(e) => setLimit(e.target.value.replace(/\D/g, ""))}
              className="min-h-10 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm text-[var(--text)] outline-none focus:border-primary-500"
            />
          </label>
          <div className="flex flex-col gap-1 pb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Left</span>
            <span className="text-sm font-semibold text-[var(--text-strong)]">
              {left}
              <span className="ml-1 font-normal text-[var(--text-muted)]">of {Number(limit) || 0}</span>
            </span>
          </div>
        </div>
      </Modal>
    </>
  );
}
