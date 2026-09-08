"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { Pill } from "@/components/table/cells";
import { Icon } from "@/components/shell/icons";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import type { Column, FilterDef, HeaderAction } from "@/components/table/types";
import { PayInvoiceModal } from "@/components/invoices/PayInvoiceModal";
import {
  fetchMerchantInvoices,
  formatAmount,
  resetWallets,
  type MerchantInvoiceRow,
} from "@/lib/api/invoices";

/**
 * Finance → Wallets (046 + 052).
 *
 * Every merchant whose wallet balance is not zero. Below zero he owes the
 * platform (an "invoice"); above zero the platform owes him (a "withdrawal").
 * The amount is LIVE (the rollup), so a merchant drops off this list the moment
 * his balance reaches zero.
 *
 *   Merchant | Bank account | Amount | Actions
 *
 * "Paid" records a payment against a debt; "Pay out" records a withdrawal.
 * When the merchant has already submitted a request the action becomes
 * "Review" (approve / reject). "Reset all wallets" zeroes every balance.
 */
export default function WalletsPage() {
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = () => setRefreshKey((k) => k + 1);
  const [target, setTarget] = React.useState<{
    mode: "record" | "decide";
    row: MerchantInvoiceRow;
  } | null>(null);
  const [resetOpen, setResetOpen] = React.useState(false);

  const columns: Array<Column<MerchantInvoiceRow>> = React.useMemo(
    () => [
      {
        key: "merchant",
        primary: true,
        label: "Merchant",
        width: "14rem",
        render: (r) => (
          <span className="text-[13px] font-semibold text-[var(--text-heading)]">
            {r.userLabel ?? `#${r.userId}`}
          </span>
        ),
      },
      {
        key: "bank",
        label: "Bank account",
        render: (r) =>
          r.bankLabel ? (
            <span className="text-[13px]">{r.bankLabel}</span>
          ) : (
            <span className="text-[13px] text-[var(--text-faint)]">
              no primary account
            </span>
          ),
      },
      {
        key: "amount",
        label: "Amount",
        align: "end",
        width: "12rem",
        render: (r) => (
          <span className="flex flex-col items-end leading-tight">
            <span
              className="text-[13px] font-semibold tabular-nums"
              style={{
                color:
                  r.direction === "withdrawal"
                    ? "var(--text-heading)"
                    : "var(--color-danger)",
              }}
            >
              {r.direction === "withdrawal" ? "+" : "-"}
              {formatAmount(r.amountSrc, r.currencyCode)}
            </span>
            {r.currencyCode !== "USD" && (
              <span className="text-[11px] tabular-nums text-[var(--text-faint)]">
                {formatAmount(r.amountBase, "USD")}
              </span>
            )}
          </span>
        ),
      },
      {
        key: "request",
        label: "Request",
        width: "9rem",
        render: (r) =>
          r.openRequest ? (
            <Pill tone="warning">pending</Pill>
          ) : (
            <span className="text-[13px] text-[var(--text-faint)]">—</span>
          ),
      },
    ],
    [],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      {
        key: "search",
        label: "Filters",
        kind: "search",
        placeholder: "merchant id…",
      },
    ],
    [],
  );

  const headerActions: HeaderAction[] = React.useMemo(
    () => [
      {
        key: "reset",
        label: "Reset all wallets",
        variant: "danger",
        permission: "wallet.reset",
        onSelect: () => setResetOpen(true),
      },
    ],
    [],
  );

  return (
    <>
      <DataTable<MerchantInvoiceRow>
        title="Wallets"
        columns={columns}
        filters={filters}
        rowKey={(r) => r.userId}
        load={fetchMerchantInvoices}
        refreshKey={refreshKey}
        showDate={false}
        exportKind="invoices"
        emptyHint="No merchant currently has an open balance."
        headerActions={headerActions}
        rowActions={[
          {
            key: "review",
            label: "Review",
            icon: <Icon name="check" size={15} />,
            tone: "warning",
            hidden: (r) => !r.openRequest,
            onSelect: (r) => setTarget({ mode: "decide", row: r }),
          },
          {
            key: "paid",
            label: "Paid",
            icon: <Icon name="check" size={15} />,
            tone: "success",
            hidden: (r) => Boolean(r.openRequest) || r.direction === "withdrawal",
            onSelect: (r) => setTarget({ mode: "record", row: r }),
          },
          {
            key: "payout",
            label: "Pay out",
            icon: <Icon name="check" size={15} />,
            tone: "success",
            hidden: (r) => Boolean(r.openRequest) || r.direction !== "withdrawal",
            onSelect: (r) => setTarget({ mode: "record", row: r }),
          },
        ]}
      />

      <PayInvoiceModal
        open={target !== null}
        mode={target?.mode ?? "record"}
        ctx={
          target
            ? {
                userId: target.row.userId,
                direction: target.row.direction,
                amountSrc: target.row.amountSrc,
                currencyCode: target.row.currencyCode,
                amountBase: target.row.amountBase,
              }
            : null
        }
        request={target?.mode === "decide" ? target.row.openRequest : null}
        onClose={() => setTarget(null)}
        onDone={() => {
          setTarget(null);
          refresh();
        }}
      />

      <ResetWalletsDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onDone={() => {
          setResetOpen(false);
          refresh();
        }}
      />
    </>
  );
}

/**
 * "Reset all wallets" — zeroes every merchant's balance (both directions) and
 * its pending bucket, posting a "Wallet reset" line to each history. It cannot
 * be undone, so the button arms only once RESET is typed in.
 */
function ResetWalletsDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (open) Promise.resolve().then(() => setText(""));
  }, [open]);

  const armed = text.trim().toUpperCase() === "RESET";

  async function run(): Promise<void> {
    if (!armed) return;
    setBusy(true);
    try {
      const n = await resetWallets();
      notify.success(`Done — ${n} wallet${n === 1 ? "" : "s"} reset to zero.`);
      onDone();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="sm"
      title="Reset all wallets"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => void run()}
            loading={busy}
            disabled={!armed}
          >
            Reset every wallet
          </Button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        <p className="text-[var(--text-muted)]">
          This zeroes the withdrawn and pending balance of{" "}
          <strong>every merchant</strong>, in both directions, and posts a
          &ldquo;Wallet reset&rdquo; line to each history. Open payment and
          withdrawal requests are rejected. This cannot be undone.
        </p>
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-heading)]">
            Type <span className="font-mono">RESET</span> to confirm
          </label>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none focus:border-[var(--color-primary)]"
            placeholder="RESET"
          />
        </div>
      </div>
    </Modal>
  );
}
