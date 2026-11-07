"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { notify } from "@/lib/notify";
import {
  correctWalletTxn,
  formatMoney,
  formatUsd,
  previewWalletCorrection,
  type WalletCorrectionFee,
  type WalletTxnCorrectionDraft,
  type WalletTxnCorrectionInput,
  type WalletTxnCorrectionPreview,
  type WalletTxnDetail,
} from "@/lib/api/wallet";

/**
 * Admin "Edit transaction" — a WALLET-ONLY correction.
 *
 * Opens pre-filled with every number of the transaction. The admin edits
 * numbers / adds fee rows, the server recomputes (one source of truth: the same
 * function the confirm path runs) and shows what the correction adds to or
 * takes from the balance. Confirming REJECTS the old transaction (note
 * mandatory) and creates the corrected one. The order is never touched.
 */

const MONEY_TYPING = /^-?\d{0,10}(\.\d{0,2})?$/;

/** What the server's strict money regex accepts, from whatever is half-typed. */
function norm(v: string | null | undefined): string {
  const t = (v ?? "").trim();
  if (t === "" || t === "-" || t === "." || t === "-.") return "0";
  return t.endsWith(".") ? t.slice(0, -1) : t;
}

function toInput(
  d: WalletTxnCorrectionDraft,
  txnId: string,
  note?: string,
): WalletTxnCorrectionInput {
  if (d.mode === "amount") {
    return { txnId, note, amountSrc: norm(d.amountSrc) };
  }
  return {
    txnId,
    note,
    primaryTotal: norm(d.primaryTotal),
    primaryCostTotal: norm(d.primaryCostTotal),
    deliveryLegFee: norm(d.deliveryLegFee),
    callcenterFee: norm(d.callcenterFee),
    rtoFee: norm(d.rtoFee),
    primaryOther: norm(d.primaryOther),
    liftTotal: norm(d.liftTotal),
    liftCostTotal: norm(d.liftCostTotal),
    freeGiftCost: norm(d.freeGiftCost),
    liftOther: norm(d.liftOther),
    costLines: d.costLines.map((l) => ({ ...l, unitCost: norm(l.unitCost) })),
    fees: d.fees.map((f) => ({ ...f, amount: norm(f.amount) })),
  };
}

type NumKey =
  | "primaryTotal"
  | "primaryCostTotal"
  | "deliveryLegFee"
  | "callcenterFee"
  | "rtoFee"
  | "primaryOther"
  | "liftTotal"
  | "liftCostTotal"
  | "freeGiftCost"
  | "liftOther"
  | "amountSrc";

function MoneyInput({
  value,
  onChange,
  label,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  className?: string;
}) {
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      value={value}
      onChange={(e) => {
        const v = e.target.value.replace(",", ".");
        if (MONEY_TYPING.test(v)) onChange(v);
      }}
      onFocus={(e) => e.currentTarget.select()}
      className={cn(
        "h-7 w-28 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2 text-end text-[12px] tabular-nums text-[var(--text)] outline-none focus:border-primary-500 focus:ring-2 focus:ring-[var(--ring)]/30",
        className,
      )}
    />
  );
}

function ETbl({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)]",
        className,
      )}
    >
      <h4 className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
        {title}
      </h4>
      <table className="w-full text-[12px] tabular-nums">
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}

function ERow({
  label,
  children,
  strong,
  accent,
}: {
  label: React.ReactNode;
  children: React.ReactNode;
  strong?: boolean;
  accent?: "success" | "danger";
}) {
  return (
    <tr
      className={cn(
        "border-b border-[var(--border-subtle)] last:border-0",
        strong && "bg-[var(--surface-muted)] font-semibold",
      )}
    >
      <td className="px-2.5 py-[3px] text-[var(--text-muted)]">{label}</td>
      <td
        className={cn(
          "px-2.5 py-[3px] text-end",
          accent === "success" && "font-semibold text-[var(--color-success)]",
          accent === "danger" && "font-semibold text-[var(--color-danger)]",
        )}
      >
        {children}
      </td>
    </tr>
  );
}

const signed = (v: string | null | undefined): string =>
  v == null ? "—" : `${v.trimStart().startsWith("-") ? "" : "+"}${v}`;

interface EditorArgs {
  detail: WalletTxnDetail | null;
  onDone: () => void;
}

export interface CorrectionEditor {
  editing: boolean;
  start: () => void;
  body: React.ReactNode;
  footer: React.ReactNode;
}

export function useCorrectionEditor({ detail, onDone }: EditorArgs): CorrectionEditor {
  const [draft, setDraft] = React.useState<WalletTxnCorrectionDraft | null>(null);
  const [initial, setInitial] = React.useState<string>("");
  const [preview, setPreview] = React.useState<WalletTxnCorrectionPreview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [calculating, setCalculating] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const seq = React.useRef(0);

  const txnId = detail?.row.id ?? "";
  const cur = detail?.row.currencyCode ?? "";
  const editing = draft != null;

  const start = (): void => {
    if (!detail?.correctionDraft) return;
    setDraft(detail.correctionDraft);
    setInitial(JSON.stringify(detail.correctionDraft));
    setPreview(null);
    setError(null);
    setConfirming(false);
    setNote("");
  };
  const cancel = (): void => {
    setDraft(null);
    setConfirming(false);
  };

  // Debounced live preview. Stale answers are dropped by sequence number.
  React.useEffect(() => {
    if (!draft || !txnId) return;
    const mine = ++seq.current;
    const t = setTimeout(() => {
      setCalculating(true);
      previewWalletCorrection(toInput(draft, txnId))
        .then((p) => {
          if (mine !== seq.current) return;
          setPreview(p);
          setError(null);
        })
        .catch((e: Error) => {
          if (mine === seq.current) setError(e.message);
        })
        .finally(() => {
          if (mine === seq.current) setCalculating(false);
        });
    }, 350);
    return () => clearTimeout(t);
  }, [draft, txnId]);

  const set = (k: NumKey, v: string): void =>
    setDraft((d) => (d ? { ...d, [k]: v } : d));
  const setFee = (i: number, patch: Partial<WalletCorrectionFee>): void =>
    setDraft((d) =>
      d ? { ...d, fees: d.fees.map((f, n) => (n === i ? { ...f, ...patch } : f)) } : d,
    );
  const setLine = (i: number, patch: { qty?: number; unitCost?: string }): void =>
    setDraft((d) =>
      d
        ? { ...d, costLines: d.costLines.map((l, n) => (n === i ? { ...l, ...patch } : l)) }
        : d,
    );

  const changed = draft != null && JSON.stringify(draft) !== initial;
  const canReview = preview != null && !error && !calculating && changed;

  const confirm = async (): Promise<void> => {
    if (!draft) return;
    setBusy(true);
    try {
      await correctWalletTxn(toInput(draft, txnId, note.trim()));
      notify.success("Transaction corrected — the old one was rejected.");
      setDraft(null);
      onDone();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // ── body ───────────────────────────────────────────────────────────────────
  let body: React.ReactNode = null;
  if (draft) {
    const b = preview?.breakdown ?? null;
    const delta = preview?.deltaBase ?? null;
    const deltaTone =
      delta == null || Number(delta) === 0
        ? undefined
        : Number(delta) > 0
          ? "success"
          : "danger";

    const summary = (
      <section className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-2.5 text-[12px]">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <span className="text-[var(--text-muted)]">
            New transaction{" "}
            <strong className="tabular-nums text-[var(--text)]">
              {preview ? formatMoney(preview.grossSrc ?? preview.grossBase, preview.grossSrc ? cur : "USD") : "…"}
            </strong>{" "}
            <span className="text-[var(--text-faint)]">
              ({preview ? formatUsd(preview.grossBase) : "…"})
            </span>
          </span>
          <span className="text-[var(--text-muted)]">
            {preview?.affects === "pending" ? "Pending balance" : "Balance"} change{" "}
            <strong
              className={cn(
                "tabular-nums",
                deltaTone === "success" && "text-[var(--color-success)]",
                deltaTone === "danger" && "text-[var(--color-danger)]",
              )}
            >
              {preview ? `${signed(preview.deltaSrc ?? preview.deltaBase)} ${preview.deltaSrc ? cur : "USD"}` : "…"}
            </strong>{" "}
            <span className="text-[var(--text-faint)]">
              ({preview ? `${signed(preview.deltaBase)} USD` : "…"})
            </span>
          </span>
          {preview && preview.affects === "withdrawn" && (
            <span className="text-[var(--text-muted)]">
              Balance {formatUsd(preview.balanceBeforeBase)} →{" "}
              <strong className="tabular-nums text-[var(--text)]">
                {formatUsd(preview.balanceAfterBase)}
              </strong>
            </span>
          )}
        </div>
        {error && <p className="mt-1.5 text-[12px] text-[var(--color-danger)]">{error}</p>}
        {calculating && !error && (
          <p className="mt-1 text-[11px] text-[var(--text-faint)]">Calculating…</p>
        )}
      </section>
    );

    const intro = (
      <p className="text-[11px] text-[var(--text-faint)]">
        Editing wallet transaction #{txnId}. Only the wallet changes — the order and its ledger stay exactly as they are.
      </p>
    );

    if (draft.mode === "amount") {
      body = (
        <div className="space-y-2">
          {intro}
          <ETbl title={`Amount (${cur || "local"})`}>
            <ERow label="Amount (negative = deduction)">
              <MoneyInput
                label="Amount"
                value={draft.amountSrc ?? ""}
                onChange={(v) => set("amountSrc", v)}
              />
            </ERow>
          </ETbl>
          {summary}
        </div>
      );
    } else {
      const hasLines = draft.costLines.length > 0;
      const num = (k: NumKey, label: string): React.ReactNode => (
        <MoneyInput label={label} value={(draft[k] as string | null) ?? ""} onChange={(v) => set(k, v)} />
      );
      const otherFees = b ? (Number(b.feesTotal) - Number(b.liftFeesTotal)).toFixed(2) : null;
      body = (
        <div className="space-y-2">
          {intro}
          <div className="grid gap-2 md:grid-cols-2">
            <ETbl title={`Primary Profit (${cur})`}>
              <ERow label="Primary total">{num("primaryTotal", "Primary total")}</ERow>
              <ERow label="Primary cost">
                {hasLines ? formatMoney(b?.primaryCostTotal ?? "…", cur) : num("primaryCostTotal", "Primary cost")}
              </ERow>
              <ERow label="Delivery fee">{num("deliveryLegFee", "Delivery fee")}</ERow>
              <ERow label="Call center fee">{num("callcenterFee", "Call center fee")}</ERow>
              <ERow label="RTO fee">{num("rtoFee", "RTO fee")}</ERow>
              {Number(draft.primaryOther ?? 0) !== 0 && (
                <ERow label="Other primary adjustment">{num("primaryOther", "Primary adjustment")}</ERow>
              )}
              <ERow strong label="= Primary net">
                {b ? formatMoney(b.primaryNet, cur) : "…"}
              </ERow>
            </ETbl>

            <ETbl title={`Profit Lift (${cur})`}>
              <ERow label="Lift total">{num("liftTotal", "Lift total")}</ERow>
              <ERow label="Lift cost">
                {hasLines ? formatMoney(b?.liftCostTotal ?? "…", cur) : num("liftCostTotal", "Lift cost")}
              </ERow>
              <ERow label="Free-gift cost">
                {hasLines ? formatMoney(b?.freeGiftCost ?? "…", cur) : num("freeGiftCost", "Free-gift cost")}
              </ERow>
              {Number(draft.liftOther ?? 0) !== 0 && (
                <ERow label="Other lift adjustment">{num("liftOther", "Lift adjustment")}</ERow>
              )}
              {b && Number(b.liftFeesTotal) > 0 && (
                <ERow label="Up/cross-sell fees">{formatMoney(`-${b.liftFeesTotal}`, cur)}</ERow>
              )}
              <ERow strong label="= Merchant lift net">
                {b ? formatMoney(b.liftNetAfterFees, cur) : "…"}
              </ERow>
            </ETbl>

            <ETbl title="Result">
              <ERow label="Primary profit">{b ? formatMoney(b.primaryNet, cur) : "…"}</ERow>
              <ERow label="Lift profit">{b ? formatMoney(b.liftNetAfterFees, cur) : "…"}</ERow>
              <ERow label="Other fees charged">
                {otherFees ? formatMoney(`-${otherFees}`, cur) : "…"}
              </ERow>
              <ERow
                strong
                label="Payout"
                accent={b && Number(b.payout) < 0 ? "danger" : "success"}
              >
                {b ? formatMoney(b.payout, cur) : "…"}{" "}
                <span className="font-normal text-[var(--text-faint)]">
                  ({preview ? formatUsd(preview.grossBase) : "…"})
                </span>
              </ERow>
              <ERow label="FX rate (local per USD)">{b?.exchangeRate ?? "…"}</ERow>
            </ETbl>

            {hasLines ? (
              <ETbl title="Product cost">
                {draft.costLines.map((l, i) => (
                  <ERow key={i} label={`#${l.productId} · ${l.kind}`}>
                    <span className="inline-flex items-center gap-1.5">
                      <input
                        aria-label="Quantity"
                        inputMode="numeric"
                        value={String(l.qty)}
                        onChange={(e) => {
                          const n = Number(e.target.value.replace(/\D/g, "").slice(0, 6));
                          setLine(i, { qty: n });
                        }}
                        className="h-7 w-12 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-1 text-center text-[12px] outline-none focus:border-primary-500"
                      />
                      <span className="text-[var(--text-faint)]">×</span>
                      <MoneyInput
                        label="Unit cost"
                        className="w-24"
                        value={l.unitCost}
                        onChange={(v) => setLine(i, { unitCost: v })}
                      />
                    </span>
                  </ERow>
                ))}
              </ETbl>
            ) : (
              <div />
            )}
          </div>

          <ETbl title="Fees Details">
            {draft.fees.length === 0 && (
              <ERow label="No fee rows — add one below">—</ERow>
            )}
            {draft.fees.map((f, i) => (
              <tr key={i} className="border-b border-[var(--border-subtle)] last:border-0">
                <td className="px-2.5 py-[3px]">
                  <input
                    aria-label="Fee name"
                    value={f.label}
                    maxLength={120}
                    onChange={(e) => setFee(i, { label: e.target.value })}
                    className="h-7 w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2 text-[12px] text-[var(--text)] outline-none focus:border-primary-500"
                  />
                </td>
                <td className="px-2.5 py-[3px] text-end">
                  <span className="inline-flex items-center gap-1.5">
                    <MoneyInput
                      label={`${f.label} amount`}
                      value={f.amount}
                      onChange={(v) => setFee(i, { amount: v })}
                    />
                    <button
                      type="button"
                      aria-label={`Remove ${f.label}`}
                      className="h-7 w-7 rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--color-danger)]"
                      onClick={() =>
                        setDraft((d) =>
                          d ? { ...d, fees: d.fees.filter((_, n) => n !== i) } : d,
                        )
                      }
                    >
                      ×
                    </button>
                  </span>
                </td>
              </tr>
            ))}
            <tr>
              <td colSpan={2} className="px-2.5 py-1.5">
                <button
                  type="button"
                  className="text-[12px] font-semibold text-primary-600 hover:underline"
                  onClick={() =>
                    setDraft((d) =>
                      d
                        ? {
                            ...d,
                            fees: [...d.fees, { feeKey: "manual", label: "", amount: "0.00" }],
                          }
                        : d,
                    )
                  }
                >
                  + Add fee row
                </button>
              </td>
            </tr>
          </ETbl>

          {summary}
        </div>
      );
    }

    if (confirming) {
      body = (
        <div className="space-y-3">
          {summary}
          <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-3 text-[13px]">
            <p className="font-semibold">This will:</p>
            <ul className="ms-4 mt-1 list-disc space-y-0.5 text-[var(--text-muted)]">
              <li>
                Reject transaction <strong>#{txnId}</strong> and remove it from the balances.
              </li>
              <li>
                Create a new transaction with the corrected numbers
                {preview ? ` (${formatMoney(preview.grossSrc ?? preview.grossBase, preview.grossSrc ? cur : "USD")})` : ""} and apply it to the balances.
              </li>
              <li>Leave the order and its ledger untouched.</li>
            </ul>
          </div>
          <Textarea
            label="Reason for rejecting the old transaction (required)"
            value={note}
            maxLength={480}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Packaging fee was forgotten on this order"
          />
        </div>
      );
    }
  }

  // ── footer ─────────────────────────────────────────────────────────────────
  let footer: React.ReactNode = null;
  if (draft) {
    footer = (
      <div className="flex w-full items-center justify-between gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => (confirming ? setConfirming(false) : cancel())}
        >
          {confirming ? "Back" : "Cancel"}
        </Button>
        {confirming ? (
          <Button
            size="sm"
            variant="danger"
            disabled={busy || note.trim().length < 3}
            onClick={() => void confirm()}
          >
            {busy ? "Saving…" : "Reject old & create new"}
          </Button>
        ) : (
          <Button size="sm" disabled={!canReview} onClick={() => setConfirming(true)}>
            {changed ? "Review & confirm" : "No changes yet"}
          </Button>
        )}
      </div>
    );
  }

  return { editing, start, body, footer };
}
