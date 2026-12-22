"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  fetchWalletOverview,
  formatMoney,
  setWalletHold,
  type WalletOverview,
} from "@/lib/api/wallet";

const TYPING_RE = /^\d{0,10}(\.\d{0,2})?$/;

/**
 * Staff: hold part of a merchant's balance so he cannot withdraw it (143).
 * The amount typed is the whole hold, it replaces the old one. No money moves.
 * Mount it only while open.
 */
export function WalletHoldDialog({
  userId,
  onClose,
  onDone,
}: {
  userId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [data, setData] = React.useState<WalletOverview | null>(null);
  const [amount, setAmount] = React.useState("");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    fetchWalletOverview(userId)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setAmount(d.holdLocal ?? "");
        setNote(d.holdNote ?? "");
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        notify.error(friendlyMessage(e).message);
        onClose();
      });
    return () => {
      cancelled = true;
    };
  }, [userId, onClose]);

  const currency = data?.withdrawnCurrency ?? "USD";
  const balance = Number(data?.balanceLocal ?? 0);
  const held = data?.holdLocal ?? null;
  const n = Number(amount || 0);
  const error =
    data && n > balance
      ? balance > 0
        ? `That is more than the ${formatMoney(data.balanceLocal ?? "0", currency)} in this wallet.`
        : "This wallet has no available balance to hold."
      : null;

  async function save(value: string): Promise<void> {
    setBusy(true);
    try {
      await setWalletHold({
        userId,
        amount: value,
        currencyCode: currency,
        note: note.trim() || null,
      });
      notify.success(
        Number(value) > 0
          ? `${formatMoney(value, currency)} is on hold.`
          : "Hold removed.",
      );
      onDone();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title="Hold balance"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {held && (
            <Button
              variant="danger"
              onClick={() => void save("0")}
              loading={busy}
            >
              Remove
            </Button>
          )}
          <Button
            onClick={() => void save(amount.replace(/\.$/, ""))}
            loading={busy}
            disabled={!data || !(n > 0) || error !== null}
          >
            Save
          </Button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        <p className="text-[var(--text-muted)]">
          Balance:{" "}
          <span className="font-semibold tabular-nums text-[var(--text-heading)]">
            {data ? formatMoney(data.balanceLocal ?? "0", currency) : "…"}
          </span>
        </p>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--text-heading)]">
            Amount to hold ({currency}) *
          </span>
          <input
            inputMode="decimal"
            value={amount}
            placeholder="0.00"
            disabled={!data}
            onChange={(e) =>
              TYPING_RE.test(e.target.value) && setAmount(e.target.value)
            }
            className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm tabular-nums outline-none focus:border-[var(--color-primary)]"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--text-heading)]">
            Comment (optional)
          </span>
          <textarea
            dir="auto"
            rows={2}
            maxLength={255}
            value={note}
            disabled={!data}
            onChange={(e) => setNote(e.target.value)}
            className="w-full resize-none rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm outline-none focus:border-[var(--color-primary)]"
          />
        </label>
        {error ? (
          <p className="text-xs text-[var(--color-danger)]">{error}</p>
        ) : (
          data &&
          n > 0 && (
            <p className="text-xs text-[var(--text-muted)]">
              The merchant can withdraw{" "}
              {formatMoney((balance - n).toFixed(2), currency)}.
            </p>
          )
        )}
      </div>
    </Modal>
  );
}
