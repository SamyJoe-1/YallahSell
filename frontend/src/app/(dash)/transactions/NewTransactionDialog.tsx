"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { AsyncField } from "@/components/table/FilterPanel";
import { TrashIcon } from "@/components/table/cells";
import type { FilterDef } from "@/components/table/types";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { uploadInvoiceProofs } from "@/lib/api/media";
import { fetchOrderMarketers } from "@/lib/api/orders";
import { fetchTraders } from "@/lib/api/admin";
import { createManualTraderTxn, fetchTraderWallet } from "@/lib/api/trader-wallet";
import {
  createManualWalletTxn,
  fetchWalletCurrencies,
  fetchWalletOverview,
  formatMoney,
  formatUsd,
} from "@/lib/api/wallet";

type Target = "merchant" | "trader";
type Type = "compensate" | "deduct";

const TYPING_RE = /^\d{0,10}(\.\d{0,2})?$/;
const MAX_DETAILS = 30;
const FIELD =
  "h-9 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none focus:border-[var(--color-primary)]";

const PICKER: Record<Target, FilterDef> = {
  merchant: {
    key: "txn-merchant",
    label: "Merchant",
    kind: "asyncselect",
    placeholder: "merchant id or name…",
    loadOptions: async (q) =>
      (await fetchOrderMarketers(q, 50)).map((m) => ({ value: m.id, label: m.label })),
  },
  trader: {
    key: "txn-trader",
    label: "Trader",
    kind: "asyncselect",
    placeholder: "trader id, name or code…",
    loadOptions: async (q) =>
      (await fetchTraders(new URLSearchParams({ search: q, perPage: "50" }))).rows.map((r) => ({
        value: r.id,
        label: `#${r.id} ${r.name} (${r.code})`,
      })),
  },
};

const TYPES: Array<{ value: Type; label: string; on: string; off: string }> = [
  {
    value: "compensate",
    label: "+ Compensate",
    on: "border-success bg-success text-white",
    off: "border-success text-success hover:bg-success/10",
  },
  {
    value: "deduct",
    label: "− Deduct",
    on: "border-danger bg-danger text-white",
    off: "border-danger text-danger hover:bg-danger/10",
  },
];

function Label({ children }: { children: React.ReactNode }) {
  return (
    <span className="mb-1 block text-xs font-medium text-[var(--text-heading)]">{children}</span>
  );
}

/**
 * Adds money to one merchant's or trader's available balance, or takes it off.
 * Mounted per open, so every open is a fresh form with a fresh key.
 */
export function NewTransactionDialog({
  canMerchant,
  canTrader,
  onClose,
  onDone,
}: {
  canMerchant: boolean;
  canTrader: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const [target, setTarget] = React.useState<Target>(canMerchant ? "merchant" : "trader");
  const [ownerId, setOwnerId] = React.useState<string | undefined>();
  const [amount, setAmount] = React.useState("");
  const [currencies, setCurrencies] = React.useState<Array<{ code: string; rate: string }>>([]);
  const [currency, setCurrency] = React.useState("USD");
  const [type, setType] = React.useState<Type | null>(null);
  const [details, setDetails] = React.useState<Array<{ key: string; value: string }>>([]);
  const [files, setFiles] = React.useState<File[]>([]);
  const [busy, setBusy] = React.useState(false);
  // One key per form: pressing the button again after a lost reply never counts twice.
  const [idemKey] = React.useState(() => crypto.randomUUID());
  const uploaded = React.useRef<{ files: File[]; path: string } | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetchWalletCurrencies()
      .then((c) => !cancelled && setCurrencies(c))
      .catch((e: unknown) => !cancelled && notify.error(friendlyMessage(e).message));
    return () => {
      cancelled = true;
    };
  }, []);

  // Start from the currency that wallet already shows.
  React.useEffect(() => {
    if (!ownerId) return;
    let cancelled = false;
    const load =
      target === "merchant"
        ? fetchWalletOverview(ownerId).then((w) => w.withdrawnCurrency)
        : fetchTraderWallet(Number(ownerId)).then((w) => w.currencyCode);
    load
      .then((c) => !cancelled && setCurrency(c ?? "USD"))
      .catch(() => !cancelled && setCurrency("USD"));
    return () => {
      cancelled = true;
    };
  }, [ownerId, target]);

  const n = Number(amount || 0);
  const rate = Number(currencies.find((c) => c.code === currency)?.rate ?? 0);
  const filled = details
    .map((d) => ({ key: d.key.trim(), value: d.value.trim() }))
    .filter((d) => d.key || d.value);
  const halfFilled = filled.some((d) => !d.key || !d.value);
  const ready = !!ownerId && n > 0 && rate > 0 && type !== null && !halfFilled;

  const setDetail = (i: number, patch: Partial<{ key: string; value: string }>): void =>
    setDetails((all) => all.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  async function submit(): Promise<void> {
    if (!ownerId || !type) return;
    setBusy(true);
    try {
      if (files.length && uploaded.current?.files !== files) {
        uploaded.current = { files, path: await uploadInvoiceProofs(files) };
      }
      const input = {
        type,
        amount: amount.replace(/\.$/, ""),
        currencyCode: currency,
        details: filled,
        proofPath: files.length ? (uploaded.current?.path ?? null) : null,
        idemKey,
      };
      await (target === "merchant"
        ? createManualWalletTxn({ ...input, userId: ownerId })
        : createManualTraderTxn({ ...input, traderId: ownerId }));
      notify.success(
        `${formatMoney(input.amount, currency)} ${type === "compensate" ? "added to" : "deducted from"} the ${target}'s available balance.`,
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
      size="md"
      title="New transaction"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={type === "deduct" ? "danger" : type ? "success" : "primary"}
            onClick={() => void submit()}
            loading={busy}
            disabled={!ready}
          >
            {type === "deduct" ? "Deduct" : type ? "Compensate" : "Create"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        <div>
          <Label>For *</Label>
          {canMerchant && canTrader && (
            <div className="mb-2 grid grid-cols-2 gap-2">
              {(["merchant", "trader"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={target === v}
                  onClick={() => {
                    if (v === target) return;
                    setTarget(v);
                    setOwnerId(undefined);
                    setCurrency("USD");
                  }}
                  className={cn(
                    "h-9 rounded-[var(--radius-md)] border text-sm font-medium",
                    target === v
                      ? "border-[var(--color-primary)] bg-[var(--surface-muted)] text-[var(--text-heading)]"
                      : "border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)]",
                  )}
                >
                  {PICKER[v].label}
                </button>
              ))}
            </div>
          )}
          <AsyncField
            key={target}
            filter={PICKER[target]}
            multi={false}
            value={ownerId}
            onChange={(v) => setOwnerId((v as string) || undefined)}
            draft={{}}
            depValue={undefined}
            t={t}
          />
        </div>

        <div>
          <Label>Amount *</Label>
          <div className="flex gap-2">
            <input
              inputMode="decimal"
              aria-label="Amount"
              value={amount}
              placeholder="0.00"
              onChange={(e) => TYPING_RE.test(e.target.value) && setAmount(e.target.value)}
              className={`${FIELD} tabular-nums`}
            />
            <select
              aria-label="Currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className={`${FIELD} max-w-24`}
            >
              {!currencies.some((c) => c.code === currency) && (
                <option value={currency}>{currency}</option>
              )}
              {currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </select>
          </div>
          {currency !== "USD" && n > 0 && rate > 0 && (
            <span className="mt-1 block text-xs text-[var(--text-faint)]">
              ≈ {formatUsd((n / rate).toFixed(2))}
            </span>
          )}
        </div>

        <div>
          <Label>Type *</Label>
          <div className="grid grid-cols-2 gap-2">
            {TYPES.map((x) => (
              <button
                key={x.value}
                type="button"
                aria-pressed={type === x.value}
                onClick={() => setType(x.value)}
                className={cn(
                  "h-11 rounded-[var(--radius-md)] border text-sm font-semibold transition-colors",
                  type === x.value ? x.on : x.off,
                )}
              >
                {x.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <Label>Details (optional)</Label>
          <div className="space-y-2">
            {details.map((d, i) => (
              <div key={i} className="flex gap-2">
                <input
                  aria-label={`Detail ${i + 1} key`}
                  value={d.key}
                  maxLength={100}
                  placeholder="Key"
                  onChange={(e) => setDetail(i, { key: e.target.value })}
                  className={`${FIELD} max-w-40`}
                />
                <input
                  aria-label={`Detail ${i + 1} value`}
                  value={d.value}
                  maxLength={500}
                  placeholder="Value"
                  onChange={(e) => setDetail(i, { value: e.target.value })}
                  className={FIELD}
                />
                <button
                  type="button"
                  aria-label={`Remove detail ${i + 1}`}
                  onClick={() => setDetails((all) => all.filter((_, j) => j !== i))}
                  className="shrink-0 px-1 text-[var(--color-danger)]"
                >
                  <TrashIcon />
                </button>
              </div>
            ))}
            {halfFilled && (
              <p className="text-xs text-[var(--color-danger)]">
                Every detail needs a key and a value.
              </p>
            )}
            {details.length < MAX_DETAILS && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setDetails((all) => [...all, { key: "", value: "" }])}
              >
                + Add detail
              </Button>
            )}
          </div>
        </div>

        <label className="block">
          <Label>Attachments (images or PDFs, optional, 8MB total)</Label>
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            className="w-full text-xs file:me-3 file:h-8 file:rounded-[var(--radius-md)] file:border file:border-[var(--border)] file:bg-[var(--surface-muted)] file:px-3 file:text-xs"
          />
          {files.length > 1 && (
            <span className="mt-1 block text-xs text-[var(--text-faint)]">
              {files.length} files will be saved as one .zip.
            </span>
          )}
        </label>
      </div>
    </Modal>
  );
}
