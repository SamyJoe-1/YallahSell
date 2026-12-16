"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { uploadInvoiceProof } from "@/lib/api/media";
import { formatMoney, formatUsd } from "@/lib/api/wallet";
import { traderWithdraw, type TraderWalletOverview } from "@/lib/api/trader-wallet";

const TYPING_RE = /^\d{0,10}(\.\d{0,2})?$/;
const FIELD =
  "h-9 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none focus:border-[var(--color-primary)]";

/** Records money paid out to the trader. Hidden when there is nothing to pay. */
export function TraderWithdrawBar({
  data,
  onDone,
}: {
  data: TraderWalletOverview | null;
  onDone: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  if (!data || !(Number(data.availableSrc) > 0)) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3">
      <p className="text-sm">
        <span className="text-[var(--text-muted)]">Available to withdraw: </span>
        <span className="font-semibold tabular-nums text-[var(--text-heading)]">
          {formatMoney(data.availableSrc, data.currencyCode)}
        </span>
        {data.currencyCode !== "USD" && (
          <span className="text-[var(--text-faint)]"> ({formatUsd(data.availableBase)})</span>
        )}
      </p>
      <Button size="sm" onClick={() => setOpen(true)}>
        Withdraw
      </Button>
      {open && (
        <WithdrawDialog
          data={data}
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            onDone();
          }}
        />
      )}
    </div>
  );
}

/** Mounted per open, so every open is a fresh form with a fresh key. */
function WithdrawDialog({
  data,
  onClose,
  onDone,
}: {
  data: TraderWalletOverview;
  onClose: () => void;
  onDone: () => void;
}) {
  const [amount, setAmount] = React.useState("");
  const [note, setNote] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState(false);
  // One key per form: pressing Confirm again after a lost reply never pays twice.
  const [idemKey] = React.useState(() => crypto.randomUUID());
  const uploaded = React.useRef<{ file: File; path: string } | null>(null);

  const cur = data.currencyCode;
  const n = Number(amount || 0);
  const tooMuch = n > Number(data.availableSrc);
  const usd = ((n / Number(data.availableSrc)) * Number(data.availableBase)).toFixed(2);

  async function submit(): Promise<void> {
    setBusy(true);
    try {
      if (file && uploaded.current?.file !== file) {
        uploaded.current = { file, path: await uploadInvoiceProof(file) };
      }
      await traderWithdraw({
        traderId: data.traderId,
        amount: amount.replace(/\.$/, ""),
        currencyCode: cur,
        note: note.trim() || null,
        proofPath: file ? (uploaded.current?.path ?? null) : null,
        idemKey,
      });
      notify.success("Withdrawal recorded.");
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
      title="Record withdrawal"
      description={`${data.traderName} (${data.traderCode})`}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={busy} disabled={!(n > 0) || tooMuch}>
            Confirm withdrawal
          </Button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        <label className="block">
          <span className="mb-1 flex items-center justify-between text-xs font-medium text-[var(--text-heading)]">
            Amount paid to the trader ({cur}) *
            <button
              type="button"
              className="text-[var(--color-primary)] hover:underline"
              onClick={() => setAmount(data.availableSrc)}
            >
              Full amount
            </button>
          </span>
          <input
            inputMode="decimal"
            autoFocus
            value={amount}
            placeholder="0.00"
            aria-invalid={tooMuch}
            onChange={(e) => TYPING_RE.test(e.target.value) && setAmount(e.target.value)}
            className={`${FIELD} tabular-nums`}
          />
          <span
            className={`mt-1 block text-xs ${tooMuch ? "text-[var(--color-danger)]" : "text-[var(--text-faint)]"}`}
          >
            {tooMuch
              ? `Only ${formatMoney(data.availableSrc, cur)} is available.`
              : cur !== "USD" && n > 0
                ? `≈ ${formatUsd(usd)}`
                : `${formatMoney(data.availableSrc, cur)} available`}
          </span>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--text-heading)]">
            Proof of payment (image or PDF, optional)
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="w-full text-xs file:me-3 file:h-8 file:rounded-[var(--radius-md)] file:border file:border-[var(--border)] file:bg-[var(--surface-muted)] file:px-3 file:text-xs"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--text-heading)]">Note</span>
          <input
            value={note}
            maxLength={500}
            placeholder="Optional"
            onChange={(e) => setNote(e.target.value)}
            className={FIELD}
          />
        </label>
      </div>
    </Modal>
  );
}
