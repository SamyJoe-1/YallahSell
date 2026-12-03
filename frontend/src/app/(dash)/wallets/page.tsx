"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { Pill, DateCell, EyeIcon } from "@/components/table/cells";
import { Icon } from "@/components/shell/icons";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import type {
  BulkAction,
  Column,
  FilterDef,
} from "@/components/table/types";
import { PayInvoiceModal } from "@/components/invoices/PayInvoiceModal";
import {
  fetchAgencyMerchantInvoices,
  fetchMerchantInvoices,
  formatAmount,
  resetWallet,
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
 *   [checkbox] | Merchant | Bank account | Amount | Request | Actions
 *
 * "Paid" records a payment against a debt; "Pay out" records a withdrawal.
 * When the merchant has already submitted a request the action becomes
 * "Review" (approve / reject) — each opens `PayInvoiceModal` for THAT one
 * merchant's amount, bank account and proof, so none of the three has a bulk
 * form: there is no single amount/bank/proof that could apply to several
 * merchants at once without risking money going to the wrong one.
 *
 * "Reset wallet" has no such per-row input (it always zeroes to the same
 * target: zero) — it IS batchable, both per-row and via the bulk bar, and
 * both share the same `wallet.reset` grant and the same
 * `InvoicesWriteService.resetOneWallet` transaction as the retired fleet-wide
 * button (see backend/src/invoices/invoices-write.service.ts).
 */
export default function WalletsPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const isAgency = useDashboardUser()?.roleKey === "agency"; // 127 — read-only scoped view
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = () => setRefreshKey((k) => k + 1);
  const [target, setTarget] = React.useState<{
    mode: "record" | "decide";
    row: MerchantInvoiceRow;
  } | null>(null);
  const [resetTargets, setResetTargets] = React.useState<
    MerchantInvoiceRow[] | null
  >(null);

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
        width: "18rem",
        render: (r) =>
          r.bankLabel ? (
            <span className="break-words text-[13px]">{r.bankLabel}</span>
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
      {
        // When the open request was made; blank when nothing is pending.
        key: "lastUpdate",
        label: "Last Update",
        width: "11rem",
        render: (r) =>
          r.openRequest ? (
            <DateCell iso={r.openRequest.createdAt} />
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

  const bulkActions: Array<BulkAction<MerchantInvoiceRow>> = React.useMemo(
    () => [
      {
        key: "reset",
        label: "Reset",
        icon: <Icon name="refresh" size={15} />,
        tone: "danger",
        permission: "wallet.reset",
        onSelect: (rows) => setResetTargets(rows),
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
        load={isAgency ? fetchAgencyMerchantInvoices : fetchMerchantInvoices}
        refreshKey={refreshKey}
        showDate={false}
        exportKind="invoices"
        emptyHint="No merchant currently has an open balance."
        bulkActions={bulkActions}
        rowActions={[
          {
            // Opens this merchant's own wallet page (cards + transactions).
            key: "view",
            label: "View",
            icon: <EyeIcon />,
            tone: "primary",
            // Staff (viewAll) and an agency (viewAgency, read-only) both open it.
            onSelect: (r) => router.push(`/wallet?userId=${r.userId}`),
          },
          {
            key: "review",
            label: "Review",
            icon: <Icon name="check" size={15} />,
            tone: "warning",
            hidden: (r) => isAgency || !r.openRequest,
            onSelect: (r) => setTarget({ mode: "decide", row: r }),
          },
          {
            key: "paid",
            label: "Paid",
            icon: <Icon name="check" size={15} />,
            tone: "success",
            hidden: (r) => isAgency || r.direction === "withdrawal",
            onSelect: (r) => setTarget({ mode: "record", row: r }),
          },
          {
            key: "payout",
            label: "Pay out",
            icon: <Icon name="check" size={15} />,
            tone: "success",
            hidden: (r) => isAgency || r.direction !== "withdrawal",
            onSelect: (r) => setTarget({ mode: "record", row: r }),
          },
          {
            key: "reset",
            label: "Reset",
            icon: <Icon name="refresh" size={15} />,
            tone: "danger",
            permission: "wallet.reset",
            onSelect: (r) => setResetTargets([r]),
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
                bankLabel: target.row.bankLabel,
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

      <ConfirmDialog
        open={resetTargets !== null}
        onClose={() => setResetTargets(null)}
        t={t}
        title={
          resetTargets && resetTargets.length > 1
            ? `Reset ${resetTargets.length} wallets`
            : "Reset wallet"
        }
        confirmLabel={
          resetTargets && resetTargets.length > 1
            ? "Reset wallets"
            : "Reset wallet"
        }
        body={
          resetTargets ? (
            resetTargets.length === 1 ? (
              <>
                Zero{" "}
                <b>
                  {resetTargets[0].userLabel ?? `#${resetTargets[0].userId}`}
                </b>
                &apos;s withdrawn and pending balance, in both directions, and
                post a &ldquo;Wallet reset&rdquo; line to their history. Any
                open payment or withdrawal request is rejected. This cannot be
                undone.
              </>
            ) : (
              <>
                Zero the withdrawn and pending balance of{" "}
                <b>{resetTargets.length} merchants</b>, in both directions, and
                post a &ldquo;Wallet reset&rdquo; line to each history. Open
                payment and withdrawal requests are rejected. Wallets already
                at zero are skipped. This cannot be undone.
              </>
            )
          ) : null
        }
        onConfirm={async () => {
          if (!resetTargets) return;
          const results = await Promise.allSettled(
            resetTargets.map((r) => resetWallet(r.userId)),
          );
          const failed = results.filter((r) => r.status === "rejected").length;
          const skipped = results.filter(
            (r) => r.status === "fulfilled" && r.value === false,
          ).length;
          const ok = results.length - failed - skipped;
          const parts = [`Reset ${ok}`];
          if (skipped) parts.push(`${skipped} already zero`);
          if (failed) parts.push(`${failed} failed`);
          (failed ? notify.warning : notify.success)(parts.join(" · ") + ".");
          refresh();
        }}
      />
    </>
  );
}
