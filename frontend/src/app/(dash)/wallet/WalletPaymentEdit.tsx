"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Select, type SelectOption } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { notify } from "@/lib/notify";
import { editInvoicePayment, fetchBankAccountOptions } from "@/lib/api/invoices";
import { formatMoney, type WalletTxnDetail } from "@/lib/api/wallet";

/**
 * Admin "Edit" for a WITHDRAWAL / INVOICE PAYMENT transaction (≤ 7 days old).
 *
 * Edit = clone + replace: the form opens pre-filled with everything of the
 * original; confirming rejects the old one, backs its balance move out and
 * applies the new figures as a fresh payment, atomically (server-side).
 */

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
const MONEY_TYPING = /^\d{0,10}(\.\d{0,2})?$/;

const SIDES: SelectOption[] = [
  { value: "withdrawal", label: "Withdrawal — we paid the merchant" },
  { value: "invoice", label: "Invoice payment — the merchant paid us" },
];

export interface PaymentEditor {
  editing: boolean;
  start: () => void;
  body: React.ReactNode;
  footer: React.ReactNode;
}

export function usePaymentEditor({
  detail,
  onDone,
}: {
  detail: WalletTxnDetail | null;
  onDone: () => void;
}): PaymentEditor {
  const p = detail?.payment ?? null;
  const [open, setOpen] = React.useState(false);
  const [amount, setAmount] = React.useState("");
  const [side, setSide] = React.useState<"withdrawal" | "invoice">("withdrawal");
  const [bank, setBank] = React.useState<string>("");
  const [banks, setBanks] = React.useState<SelectOption[]>([]);
  const [note, setNote] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const userId = detail?.row.userId ?? null;
  const cur = p?.currencyCode ?? "";

  const start = (): void => {
    if (!p) return;
    setAmount(p.amountSrc);
    setSide(p.direction);
    setBank(p.bankAccountId ?? "");
    setNote(p.note ?? "");
    setReason("");
    setOpen(true);
  };
  const cancel = (): void => setOpen(false);

  React.useEffect(() => {
    if (!open || !userId) return;
    let off = false;
    fetchBankAccountOptions(userId)
      .then((rows) => {
        if (!off) setBanks(rows.map((r) => ({ value: r.id, label: r.label })));
      })
      .catch(() => {
        if (!off) setBanks([]);
      });
    return () => {
      off = true;
    };
  }, [open, userId]);

  const amountOk = MONEY.test(amount) && Number(amount) > 0;
  const reasonOk = reason.trim().length >= 3;
  const changed =
    p != null &&
    (amount !== p.amountSrc ||
      side !== p.direction ||
      bank !== (p.bankAccountId ?? "") ||
      note.trim() !== (p.note ?? "").trim());

  const confirm = async (): Promise<void> => {
    if (!p) return;
    setBusy(true);
    try {
      await editInvoicePayment({
        id: p.paymentId,
        amountSrc: amount,
        direction: side,
        bankAccountId: bank || null,
        note: note.trim() || null,
        reason: reason.trim(),
      });
      notify.success("Payment edited — the old one was rejected and its balance move undone.");
      setOpen(false);
      onDone();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  let body: React.ReactNode = null;
  let footer: React.ReactNode = null;
  if (open && p) {
    body = (
      <div className="space-y-3">
        <p className="text-[12px] text-[var(--text-faint)]">
          Editing transaction #{detail?.row.id}. Original:{" "}
          <strong className="tabular-nums text-[var(--text)]">{formatMoney(p.amountSrc, cur)}</strong>
          {p.editableUntil ? ` · editable until ${new Date(p.editableUntil).toLocaleString()}` : ""}.
        </p>

        <Select
          label="Type"
          options={SIDES}
          value={SIDES.find((o) => o.value === side) ?? null}
          onChange={(o) => o && setSide(o.value as "withdrawal" | "invoice")}
          isSearchable={false}
        />

        <label className="block text-sm font-medium text-[var(--text)]">
          Amount ({cur})
          <input
            inputMode="decimal"
            value={amount}
            onChange={(e) => {
              const v = e.target.value.replace(",", ".");
              if (MONEY_TYPING.test(v)) setAmount(v);
            }}
            className="mt-1.5 h-10 w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] tabular-nums text-[var(--text)] outline-none focus:border-primary-500 focus:ring-2 focus:ring-[var(--ring)]/30"
          />
        </label>

        <Select
          label="Bank account"
          options={banks}
          value={banks.find((o) => o.value === bank) ?? null}
          onChange={(o) => setBank(o?.value ?? "")}
          isClearable
          placeholder="Primary account of the merchant"
        />

        <Textarea
          label="Note"
          value={note}
          maxLength={400}
          onChange={(e) => setNote(e.target.value)}
        />

        <Textarea
          label="Why are you editing this? (required)"
          value={reason}
          maxLength={300}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Wrong amount and wrong note were entered"
        />

        <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-3 text-[13px]">
          <p className="font-semibold">On confirm:</p>
          <ul className="ms-4 mt-1 list-disc space-y-0.5 text-[var(--text-muted)]">
            <li>
              Transaction <strong>#{detail?.row.id}</strong> is rejected and its effect on the
              balance is undone.
            </li>
            <li>A new transaction with the figures above is created and applied to the balance.</li>
            <li>Both stay in the history; the reason is saved on the audit log.</li>
          </ul>
        </div>
      </div>
    );
    footer = (
      <div className="flex w-full items-center justify-between gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={cancel}>
          Cancel
        </Button>
        <Button
          size="sm"
          variant="danger"
          disabled={busy || !amountOk || !reasonOk || !changed}
          onClick={() => void confirm()}
        >
          {busy ? "Saving…" : changed ? "Reject old & create new" : "No changes yet"}
        </Button>
      </div>
    );
  }

  return { editing: open, start, body, footer };
}
