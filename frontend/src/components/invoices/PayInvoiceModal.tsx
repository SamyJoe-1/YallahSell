"use client";

import * as React from "react";
import Link from "next/link";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { uploadInvoiceProof } from "@/lib/api/media";
import {
  decideInvoicePayment,
  fetchBankAccountOptions,
  formatAmount,
  proofHref,
  recordInvoicePayment,
  requestInvoicePayment,
  requestWithdrawal,
  type BankAccountOption,
  type InvoiceDirection,
  type InvoicePaymentRow,
} from "@/lib/api/invoices";

/**
 * The one payment dialog (046 + 052), in four modes:
 *
 *   record   admin marks a balance settled now — "Paid" on a debt, "Pay out"
 *            on a credit. Direction comes from `ctx.direction`.
 *   request  merchant submits a "Pay" — creates a pending request, moves nothing.
 *   withdraw merchant submits a withdrawal of his positive balance — pending.
 *   decide   admin approves (moves the balance) or rejects a merchant request.
 *
 * `amountSrc` is entered in the wallet currency (a single local currency, or
 * USD). A withdrawal can also be typed in USD, which fills the wallet amount.
 * "Full amount" fills the balance; the server clamps and refuses anything
 * over it. Proof is required only when a merchant pays an invoice (`request`); a
 * withdrawal asks for none, and it stays optional on `record`.
 */

type Mode = "record" | "request" | "withdraw" | "decide";

const MONEY_RE = /^\d{0,12}(\.\d{0,2})?$/;

interface Ctx {
  /** Required for `record`. */
  userId?: string;
  /** Which side of the balance. Defaults to `invoice`. */
  direction?: InvoiceDirection;
  amountSrc: string;
  currencyCode: string;
  amountBase: string;
  bankLabel?: string | null;
  /** Local-per-USD rate the server divides by. Absent ⇒ derived from the balance. */
  blendedRate?: string | null;
  /** Withdraw only: the server's minimum, in wallet currency and USD. */
  minSrc?: string | null;
  minBase?: string | null;
}

/** Local units per USD — the figure `InvoicesWriteService` divides by. */
function localRate(ctx: Ctx, currency: string): number {
  if (currency === "USD") return 1;
  return Number(ctx.blendedRate) > 0
    ? Number(ctx.blendedRate)
    : Number(ctx.amountSrc) / Number(ctx.amountBase);
}

/**
 * The wallet-currency amount for a typed USD one. The whole balance and the
 * minimum map to their exact local figures, so a rounding cent can't refuse them.
 */
function srcFromUsd(usd: string, ctx: Ctx, currency: string): string {
  const base = Number(usd || 0);
  if (!(base > 0)) return "";
  if (Math.abs(base - Number(ctx.amountBase)) < 0.001) return ctx.amountSrc;
  const src = (
    Math.round((base * localRate(ctx, currency) + Number.EPSILON) * 100) / 100
  ).toFixed(2);
  const reachesMin = ctx.minBase != null && base >= Number(ctx.minBase);
  return reachesMin && Number(src) < Number(ctx.minSrc) ? ctx.minSrc! : src;
}

/**
 * The USD the server will record for `amountSrc` — mirrors
 * `InvoicesWriteService.prepare`: USD passes through; local is src ÷ blended
 * rate rounded to cents; within a cent of the whole balance snaps to it.
 */
function usdPreview(amount: string, ctx: Ctx | null, currency: string): string {
  const src = Number(amount || 0);
  if (!ctx || !(src > 0)) return "0.00";
  const outBase = Number(ctx.amountBase);
  let base: number;
  if (currency === "USD") {
    base = src;
  } else {
    const rate = localRate(ctx, currency);
    base = Math.round((src / rate + Number.EPSILON) * 100) / 100;
  }
  if (Math.abs(base - outBase) <= 0.01) base = outBase;
  return base.toFixed(2);
}

export function PayInvoiceModal({
  open,
  mode,
  ctx,
  request,
  onClose,
  onDone,
}: {
  open: boolean;
  mode: Mode;
  ctx: Ctx | null;
  /** The merchant's open request — required for `decide`. */
  request?: InvoicePaymentRow | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [amount, setAmount] = React.useState("");
  // What he typed in the USD box; null while the wallet amount drives it.
  const [usdDraft, setUsdDraft] = React.useState<string | null>(null);
  const [note, setNote] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [dragOver, setDragOver] = React.useState(false);
  const [banks, setBanks] = React.useState<BankAccountOption[]>([]);
  const [bankId, setBankId] = React.useState("");

  const isMerchantSubmit = mode === "request" || mode === "withdraw";

  React.useEffect(() => {
    if (!open) return;
    // Microtask defer — same idiom as the other dialogs in this app; the lint
    // rule forbids a synchronous setState in an effect body.
    Promise.resolve().then(() => {
      setAmount("");
      setUsdDraft(null);
      setNote("");
      setFile(null);
      setBusy(false);
      setBankId("");
    });
    if (isMerchantSubmit) {
      fetchBankAccountOptions()
        .then((opts) => {
          setBanks(opts);
          const primary = opts.find((o) => o.isPrimary) ?? opts[0];
          if (primary) setBankId(primary.id);
        })
        .catch(() => setBanks([]));
    }
  }, [open, isMerchantSubmit]);

  const direction: InvoiceDirection =
    ctx?.direction ?? request?.direction ?? "invoice";
  const isWithdraw = direction === "withdrawal";
  const currency = ctx?.currencyCode ?? request?.currencyCode ?? "USD";
  const outstanding = ctx?.amountSrc ?? "0.00";

  const amountNum = Number(amount || 0);
  const outNum = Number(outstanding || 0);
  const minSrc = mode === "withdraw" ? (ctx?.minSrc ?? null) : null;
  const amountError =
    mode === "decide"
      ? null
      : amount.trim() === ""
        ? "Enter how much to pay."
        : amountNum <= 0
          ? "The amount must be greater than zero."
          : amountNum > outNum + 0.001
            ? `That is more than the ${formatAmount(outstanding, currency)} ${
                isWithdraw ? "available" : "outstanding"
              }.`
            : minSrc && amountNum < Number(minSrc) - 0.001
              ? `The minimum is ${formatAmount(minSrc, currency)}.`
              : null;

  async function submitPayment(): Promise<void> {
    if (!ctx || amountError) return;
    if (mode === "request" && !file) {
      notify.error("Attach a document — proof is required.");
      return;
    }
    setBusy(true);
    try {
      let proofPath: string | null = null;
      if (file) proofPath = await uploadInvoiceProof(file);
      if (mode === "record") {
        await recordInvoicePayment({
          userId: ctx.userId!,
          amountSrc: amount.trim(),
          proofPath,
          note: note.trim() || null,
        });
        notify.success(
          isWithdraw
            ? "Pay-out recorded — the balance was updated."
            : "Payment recorded — the invoice balance was updated.",
        );
      } else {
        const payload = {
          amountSrc: amount.trim(),
          bankAccountId: bankId || null,
          proofPath,
          note: note.trim() || null,
        };
        if (mode === "withdraw") await requestWithdrawal(payload);
        else
          await requestInvoicePayment({
            ...payload,
            // `request` mode refuses to submit without a file (checked above).
            proofPath: proofPath as string,
          });
        notify.success("Request sent — an admin will review it.");
      }
      onDone();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  }

  async function decide(decision: "approve" | "reject"): Promise<void> {
    if (!request) return;
    setBusy(true);
    try {
      // Whoever SENDS the money attaches the receipt: approving a withdrawal
      // means the platform is paying, so it may attach its own (optional).
      let proofPath: string | null = null;
      if (decision === "approve" && request.direction === "withdrawal" && file) {
        proofPath = await uploadInvoiceProof(file);
      }
      await decideInvoicePayment({
        id: request.id,
        decision,
        note: note.trim() || null,
        proofPath,
      });
      notify.success(
        decision === "approve"
          ? "Approved — the invoice balance was updated."
          : "Request rejected.",
      );
      onDone();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  }

  const title =
    mode === "decide"
      ? "Review payment request"
      : mode === "withdraw"
        ? "Request withdrawal"
        : mode === "request"
          ? "Pay invoice"
          : isWithdraw
            ? "Record pay-out"
            : "Record payment";

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="sm"
      title={title}
      footer={
        mode === "decide" ? (
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => void decide("reject")}
              loading={busy}
            >
              Reject
            </Button>
            <Button onClick={() => void decide("approve")} loading={busy}>
              Approve
            </Button>
          </div>
        ) : (
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              onClick={() => void submitPayment()}
              loading={busy}
              disabled={
                amountError !== null ||
                (mode === "withdraw" && banks.length === 0)
              }
            >
              {mode === "record" ? "Confirm payment" : "Send request"}
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-3 text-sm">
        {mode === "decide" && request ? (
          <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
            <Line label="Amount">
              <span className="font-semibold tabular-nums">
                {formatAmount(request.amountSrc, request.currencyCode)}
              </span>
              <span className="ms-1 text-[var(--text-faint)]">
                ({formatAmount(request.amountBase, "USD")})
              </span>
            </Line>
            {request.bankLabel && (
              <Line label="Bank">{request.bankLabel}</Line>
            )}
            {request.note && <Line label="Merchant note">{request.note}</Line>}
            {request.direction !== "withdrawal" && (
            <Line label="Proof">
              {request.proofUrl ? (
                <a
                  href={proofHref(request.proofUrl) ?? "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--color-primary)] hover:underline"
                >
                  View attachment
                </a>
              ) : (
                <span className="text-[var(--text-faint)]">none</span>
              )}
            </Line>
            )}
          </div>
        ) : (
          <>
            {mode === "record" && ctx?.bankLabel && (
              <p className="break-all text-[var(--text-muted)]">
                Bank:{" "}
                <span className="font-semibold text-[var(--text-heading)]">
                  {ctx.bankLabel}
                </span>
              </p>
            )}
            <p className="text-[var(--text-muted)]">
              {isWithdraw ? "Available" : "Outstanding"}:{" "}
              <span className="font-semibold text-[var(--text-heading)] tabular-nums">
                {formatAmount(outstanding, currency)}
              </span>
              {currency !== "USD" && ctx && (
                <span className="text-[var(--text-faint)]">
                  {" "}
                  ({formatAmount(ctx.amountBase, "USD")})
                </span>
              )}
            </p>

            <div>
              <label className="mb-1 flex items-center justify-between text-xs font-medium text-[var(--text-heading)]">
                <span>
                  {isWithdraw ? "Amount to withdraw" : "Amount to pay"} (
                  {currency}) *
                </span>
                <button
                  type="button"
                  className="text-[var(--color-primary)] hover:underline"
                  onClick={() => {
                    setUsdDraft(null);
                    setAmount(outstanding);
                  }}
                >
                  Full amount
                </button>
              </label>
              <input
                inputMode="decimal"
                value={amount}
                onChange={(e) => {
                  if (!MONEY_RE.test(e.target.value)) return;
                  setUsdDraft(null);
                  setAmount(e.target.value);
                }}
                className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm tabular-nums outline-none focus:border-[var(--color-primary)]"
                placeholder="0.00"
              />
              {amountError && amount.trim() !== "" && (
                <p className="mt-1 text-xs text-[var(--color-danger)]">
                  {amountError}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-heading)]">
                {isWithdraw ? "You will receive" : "Counted against balance"}{" "}
                (USD)
              </label>
              {mode === "withdraw" && ctx ? (
                <input
                  inputMode="decimal"
                  aria-label="You will receive (USD)"
                  value={
                    usdDraft ??
                    (amount ? usdPreview(amount, ctx, currency) : "")
                  }
                  onChange={(e) => {
                    const usd = e.target.value;
                    if (!MONEY_RE.test(usd)) return;
                    setUsdDraft(usd);
                    setAmount(srcFromUsd(usd, ctx, currency));
                  }}
                  className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm font-semibold tabular-nums outline-none focus:border-[var(--color-primary)]"
                  placeholder="0.00"
                />
              ) : (
                <input
                  readOnly
                  tabIndex={-1}
                  value={usdPreview(amount, ctx, currency)}
                  className="h-9 w-full cursor-default rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-2 text-sm font-semibold tabular-nums outline-none"
                />
              )}
              {minSrc && (
                <p className="mt-1 text-[11px] text-[var(--text-faint)]">
                  Minimum: {formatAmount(minSrc, currency)} (
                  {currency === "USD"
                    ? "200 SAR"
                    : formatAmount(ctx?.minBase ?? "0", "USD")}
                  )
                </p>
              )}
              {mode !== "withdraw" && currency !== "USD" && (
                <p className="mt-1 text-[11px] text-[var(--text-faint)]">
                  The USD amount is the one recorded against your balance.
                </p>
              )}
            </div>

            {isMerchantSubmit && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-heading)]">
                  Bank account {isWithdraw ? "*" : ""}
                </label>
                {banks.length === 0 ? (
                  <p className="text-xs text-[var(--color-danger)]">
                    <Link
                      href="/my-bank-accounts?add=1"
                      className="font-semibold underline"
                    >
                      Add
                    </Link>{" "}
                    a bank account first
                  </p>
                ) : (
                  <select
                    value={bankId}
                    onChange={(e) => setBankId(e.target.value)}
                    className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none focus:border-[var(--color-primary)]"
                  >
                    {banks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label}
                        {b.isPrimary ? " — primary" : ""}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* A withdrawal needs no receipt from him — the platform pays and
                attaches its own proof. Only an invoice payment asks for one. */}
            {mode !== "withdraw" && (
            <ProofDrop
              file={file}
              required={mode === "request"}
              dragOver={dragOver}
              onDragOver={setDragOver}
              onPick={setFile}
            />
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-heading)]">
                Note
              </label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none focus:border-[var(--color-primary)]"
              />
            </div>
          </>
        )}

        {mode === "decide" && request?.direction === "withdrawal" && (
          <ProofDrop
            label="Your transfer receipt (optional)"
            file={file}
            required={false}
            dragOver={dragOver}
            onDragOver={setDragOver}
            onPick={setFile}
          />
        )}

        {mode === "decide" && (
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-heading)]">
              Decision note
            </label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              placeholder="Optional — shown to the merchant on a rejection"
              className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none focus:border-[var(--color-primary)]"
            />
          </div>
        )}
      </div>
    </Modal>
  );
}

function Line({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-[var(--text-faint)]">{label}</span>
      <span className="text-end text-[var(--text-heading)]">{children}</span>
    </div>
  );
}

const PROOF_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

function ProofDrop({
  label = "Proof of payment",
  file,
  required = false,
  dragOver,
  onDragOver,
  onPick,
}: {
  label?: string;
  file: File | null;
  required?: boolean;
  dragOver: boolean;
  onDragOver: (v: boolean) => void;
  onPick: (f: File | null) => void;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-[var(--text-heading)]">
        {label} {required ? "*" : ""}
      </label>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          onDragOver(true);
        }}
        onDragLeave={() => onDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          onDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) onPick(f);
        }}
        onClick={() => inputRef.current?.click()}
        className={[
          "flex cursor-pointer items-center justify-center rounded-[var(--radius-md)] border border-dashed px-3 py-4 text-xs transition-colors",
          dragOver
            ? "border-[var(--color-primary)] bg-[var(--color-primary)]/5"
            : "border-[var(--border)] bg-[var(--surface-muted)] hover:bg-[var(--surface)]",
        ].join(" ")}
      >
        {file ? (
          <span className="flex items-center gap-2 text-[var(--text-heading)]">
            {file.name}
            <button
              type="button"
              className="text-[var(--color-danger)] hover:underline"
              onClick={(e) => {
                e.stopPropagation();
                onPick(null);
              }}
            >
              remove
            </button>
          </span>
        ) : (
          <span className="text-[var(--text-faint)]">
            Drop a receipt here, or click to choose (image or PDF
            {required ? "" : " — optional"})
          </span>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={PROOF_ACCEPT}
        hidden
        onChange={(e) => onPick(e.target.files?.[0] ?? null)}
      />
    </div>
  );
}
