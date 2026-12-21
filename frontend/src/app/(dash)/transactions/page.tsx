"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import {
  Pill,
  DateCell,
  EyeIcon,
  TrashIcon,
  PrinterIcon,
  openWalletTxnPrint,
} from "@/components/table/cells";
import { Icon } from "@/components/shell/icons";
import type { BulkAction, Column, FilterDef } from "@/components/table/types";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import {
  fetchAdminTransactions,
  fetchAgencyTransactions,
  deleteWalletTxn,
  fetchWalletTransaction,
  setWalletTxnStatus,
  formatMoney,
  formatUsd,
  WALLET_STATUS_TONE,
  type WalletTxnDetail,
  type WalletTxnRow,
} from "@/lib/api/wallet";
import { proofHref } from "@/lib/api/invoices";
import { fetchOrderMarketers } from "@/lib/api/orders";
import { BalanceDetails, ManualDetails, PaymentDetails } from "../wallet/PaymentDetails";
import { usePaymentEditor } from "../wallet/WalletPaymentEdit";
import { NewTransactionDialog } from "./NewTransactionDialog";

/**
 * Transactions — the admin-only feed of EVERY user's wallet transactions
 * (`wallet.viewAll`). Replaces the staff "Wallet" sidebar row, which only ever
 * showed the admin's own empty wallet. A merchant's own wallet is still
 * reached from the Users table's Wallet row action (`/wallet?userId=`).
 *
 * FOUR VERBS — Approve, Reject, Pending, Delete — each available BOTH per-row
 * and in bulk, and each routed through a confirm dialog.
 *
 * ONE eligibility rule, shared by the per-row `hidden` and the bulk skip:
 *   Approve / Reject   kind 'order' AND status 'pending'
 *   Pending            kind 'order' AND status 'approved' AND created < 7d ago
 *   Delete             any row except a compensation / deduction (undone by
 *                      creating the opposite one)
 * A per-row button that fails the rule is not rendered. A bulk run silently
 * SKIPS the rows that fail it and reports the count — so selecting ten orders
 * in mixed statuses and hitting "Approve" approves the pending ones and leaves
 * the rest untouched.
 *
 * Approve / Reject / Pending gate on `wallet.review`; Delete on `wallet.viewAll`
 * (it moves no balance — `wallet_rollup` is the durable ledger).
 */

const WEEK_MS = 7 * 86_400_000;

type TxnAction = "approve" | "reject" | "pending" | "delete";

/** The ONE eligibility rule per verb — used by row `hidden` and bulk skip. */
const ELIGIBLE: Record<TxnAction, (r: WalletTxnRow) => boolean> = {
  approve: (r) => r.kind === "order" && r.status === "pending",
  reject: (r) => r.kind === "order" && r.status === "pending",
  pending: (r) =>
    r.kind === "order" &&
    r.status === "approved" &&
    Date.now() - new Date(r.createdAt).getTime() < WEEK_MS,
  delete: (r) => r.kind !== "compensate" && r.kind !== "deduct" && r.kind !== "adjustment",
};

/** Why this row does not qualify for the action, in words the user can act on. */
function skipReason(r: WalletTxnRow, action: TxnAction): string {
  if (r.kind === "compensate" || r.kind === "deduct") {
    return "Compensations and deductions can't be changed or deleted. To undo one, create the opposite one with New transaction.";
  }
  if (action === "delete") return "A wallet reset can't be deleted.";
  if (r.kind !== "order") return "Only order transactions can be approved, rejected or set to pending.";
  if (action === "pending") return "Only orders approved in the last 7 days can go back to pending.";
  return "Only pending transactions can be approved or rejected.";
}

/** Each distinct reason once, for the rows the action leaves out. */
const skipReasons = (rows: WalletTxnRow[], action: TxnAction): string =>
  [...new Set(rows.filter((r) => !ELIGIBLE[action](r)).map((r) => skipReason(r, action)))].join(" ");

const NEXT_STATUS = {
  approve: "approved",
  reject: "rejected",
  pending: "pending",
} as const;

const META: Record<
  TxnAction,
  { title: string; verb: string; past: string; tone: "danger" | "default" }
> = {
  approve: { title: "Approve", verb: "Approve", past: "Approved", tone: "default" },
  reject: { title: "Reject", verb: "Reject", past: "Rejected", tone: "danger" },
  pending: { title: "Send back to pending", verb: "Set pending", past: "Set to pending", tone: "default" },
  delete: { title: "Delete", verb: "Delete", past: "Deleted", tone: "danger" },
};

/** One label / value line in the compact details popup. */
function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-faint)]">
        {label}
      </span>
      <span className="text-[13px] text-[var(--text-heading)]">{value}</span>
    </div>
  );
}

export default function TransactionsPage() {
  const router = useAppRouter();
  const me = useDashboardUser();
  const isAgency = me?.roleKey === "agency"; // 127 — read-only scoped view
  const canMerchant = !isAgency && (me?.permissions ?? []).includes("wallet.review");
  const canTrader = !isAgency && (me?.permissions ?? []).includes("traders.wallet.manage");
  const [creating, setCreating] = React.useState(false);
  const { t } = useI18n();

  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);

  const [details, setDetails] = React.useState<WalletTxnRow | null>(null);
  // The grid row does not carry the balance before/after (every row) or a
  // payment's who/when/proof — fetched once when the popup opens.
  const [detail, setDetail] = React.useState<WalletTxnDetail | null>(null);
  const payment = detail?.payment ?? null;
  React.useEffect(() => {
    if (!details) return;
    let cancelled = false;
    fetchWalletTransaction(details.id)
      .then((d) => !cancelled && setDetail(d))
      .catch(() => !cancelled && setDetail(null));
    return () => {
      cancelled = true;
      setDetail(null);
    };
  }, [details]);
  // Admin "Edit" on a withdrawal / invoice payment (clone + replace, <= 7 days).
  const pe = usePaymentEditor({
    detail,
    onDone: () => {
      setDetails(null);
      refresh();
    },
  });
  const [confirm, setConfirm] = React.useState<{
    rows: WalletTxnRow[];
    action: TxnAction;
  } | null>(null);

  const eligibleCount = confirm
    ? confirm.rows.filter(ELIGIBLE[confirm.action]).length
    : 0;
  const skippedCount = confirm ? confirm.rows.length - eligibleCount : 0;

  const runConfirmed = React.useCallback(async () => {
    if (!confirm) return;
    const { rows, action } = confirm;
    const targets = rows.filter(ELIGIBLE[action]);
    const skipped = rows.length - targets.length;

    if (targets.length === 0) {
      notify.info(`Nothing to ${META[action].verb.toLowerCase()}. ${skipReasons(rows, action)}`);
      return;
    }

    const results = await Promise.allSettled(
      targets.map((r) =>
        action === "delete"
          ? deleteWalletTxn(r.id)
          : setWalletTxnStatus(r.id, NEXT_STATUS[action]),
      ),
    );
    const failed = results.filter((r) => r.status === "rejected").length;
    const ok = results.length - failed;

    const parts = [`${META[action].past} ${ok}`];
    if (skipped) parts.push(`skipped ${skipped}`);
    const why = skipped ? ` ${skipReasons(rows, action)}` : "";
    if (failed) parts.push(`${failed} failed`);
    (failed ? notify.warning : notify.success)(parts.join(" · ") + "." + why);
    refresh();
  }, [confirm, refresh]);

  const columns: Array<Column<WalletTxnRow>> = React.useMemo(
    () => [
      {
        key: "user",
        primary: true,
        label: "User",
        width: "12rem",
        render: (r) => (
          <span className="text-[13px] font-semibold text-[var(--text-heading)]">
            {r.userLabel ?? `#${r.userId}`}
          </span>
        ),
      },
      {
        key: "amount",
        sortable: true,
        label: "Amount",
        align: "end",
        width: "9rem",
        render: (r) => {
          const neg = r.grossBase.startsWith("-");
          return (
            <span className="flex flex-col items-end leading-tight">
              <span
                className="text-[13px] font-semibold tabular-nums"
                style={{ color: neg ? "var(--color-danger)" : "var(--text-heading)" }}
              >
                {formatMoney(r.grossSrc ?? r.grossBase, r.currencyCode ?? "USD")}
              </span>
              <span className="text-[11px] tabular-nums text-[var(--text-faint)]">
                {formatUsd(r.grossBase)}
              </span>
            </span>
          );
        },
      },
      {
        key: "label",
        label: "Label",
        render: (r) => {
          const proof = proofHref(r.proofUrl ?? null);
          return (
            <span className="flex flex-col items-start leading-tight">
              <span className="text-[13px]">{r.label}</span>
              {proof && (
                <a
                  href={proof}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-[var(--color-primary)] hover:underline"
                  onClick={(e) => e.stopPropagation()}
                >
                  Proof
                </a>
              )}
            </span>
          );
        },
      },
      {
        key: "order",
        label: "Order ID",
        width: "9rem",
        render: (r) =>
          r.orderId ? (
            <button
              type="button"
              className="text-start text-[13px] font-semibold tabular-nums text-[var(--color-primary)] hover:underline"
              onClick={() => router.push(`/orders/${r.orderId}`)}
            >
              {r.orderId}
            </button>
          ) : (
            <span className="text-[13px] text-[var(--text-faint)]">—</span>
          ),
      },
      {
        key: "status",
        sortable: true,
        label: "Status",
        width: "8rem",
        render: (r) => <Pill tone={WALLET_STATUS_TONE[r.status]}>{r.status}</Pill>,
      },
      {
        key: "createdAt",
        sortable: true,
        label: "Date",
        width: "10rem",
        render: (r) => <DateCell iso={r.createdAt} />,
      },
    ],
    [router],
  );

  // Agency: filter the feed by one of ITS merchants (scoped list; the server
  // ANDs `userId` with the agency set, so an outside id returns nothing).
  const merchantLabels = React.useRef(new Map<string, string>());
  const loadMerchants = React.useCallback(async (q: string) => {
    const rows = await fetchOrderMarketers(q, 50);
    return rows.map((m) => {
      merchantLabels.current.set(m.id, m.label);
      return { value: m.id, label: m.label };
    });
  }, []);

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: "Filters", kind: "search", placeholder: "order id…" },
      ...(isAgency
        ? [
            {
              key: "userId",
              label: "Merchant",
              kind: "asyncselect" as const,
              loadOptions: loadMerchants,
              resolveLabel: (v: string) => merchantLabels.current.get(v),
              placeholder: "Merchant",
            },
          ]
        : []),
      {
        key: "status",
        label: "Status",
        kind: "select",
        options: [
          { value: "approved", label: "approved" },
          { value: "pending", label: "pending" },
          { value: "rejected", label: "rejected" },
        ],
      },
      {
        key: "kind",
        label: "Source",
        kind: "select",
        options: [
          { value: "order", label: "order" },
          { value: "adjustment", label: "adjustment" },
          { value: "payout", label: "payout" },
          { value: "refund", label: "refund" },
          { value: "commission", label: "commission" },
          { value: "compensate", label: "compensation" },
          { value: "deduct", label: "deduction" },
        ],
      },
      {
        key: "docType",
        label: "Type",
        kind: "select",
        options: [
          { value: "payout", label: "Payout — we owe" },
          { value: "invoice", label: "Invoice — they owe" },
        ],
      },
    ],
    [isAgency, loadMerchants],
  );

  const bulkActions: Array<BulkAction<WalletTxnRow>> = [
    {
      key: "approve",
      label: "Approve",
      icon: <Icon name="check" size={15} />,
      onSelect: (rows) => setConfirm({ rows, action: "approve" }),
      permission: "wallet.review",
    },
    {
      key: "reject",
      label: "Reject",
      icon: <Icon name="x" size={15} />,
      tone: "danger",
      onSelect: (rows) => setConfirm({ rows, action: "reject" }),
      permission: "wallet.review",
    },
    {
      key: "pending",
      label: "Pending",
      icon: <Icon name="refresh" size={15} />,
      onSelect: (rows) => setConfirm({ rows, action: "pending" }),
      permission: "wallet.review",
    },
    {
      key: "delete",
      label: "Delete",
      icon: <TrashIcon />,
      tone: "danger",
      onSelect: (rows) => setConfirm({ rows, action: "delete" }),
      permission: "wallet.viewAll",
    },
  ];

  return (
    <div className="space-y-4">
      <DataTable<WalletTxnRow>
        title={t("nav.transactions")}
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={isAgency ? fetchAgencyTransactions : fetchAdminTransactions}
        refreshKey={refreshKey}
        showDate
        bulkActions={bulkActions}
        headerActions={
          canMerchant || canTrader
            ? [{ key: "create", label: "New transaction", onSelect: () => setCreating(true) }]
            : []
        }
        rowActions={[
          {
            key: "approve",
            label: "Approve",
            icon: <Icon name="check" size={15} />,
            tone: "success",
            permission: "wallet.review",
            hidden: (r) => !ELIGIBLE.approve(r),
            onSelect: (row) => setConfirm({ rows: [row], action: "approve" }),
          },
          {
            key: "reject",
            label: "Reject",
            icon: <Icon name="x" size={15} />,
            tone: "danger",
            permission: "wallet.review",
            hidden: (r) => !ELIGIBLE.reject(r),
            onSelect: (row) => setConfirm({ rows: [row], action: "reject" }),
          },
          {
            key: "pending",
            label: "Pending",
            icon: <Icon name="refresh" size={15} />,
            tone: "warning",
            permission: "wallet.review",
            hidden: (r) => !ELIGIBLE.pending(r),
            onSelect: (row) => setConfirm({ rows: [row], action: "pending" }),
          },
          {
            key: "details",
            label: "Details",
            icon: <EyeIcon />,
            tone: "primary",
            onSelect: setDetails,
          },
          {
            key: "print",
            label: "Print",
            icon: <PrinterIcon />,
            tone: "default",
            onSelect: (r) => openWalletTxnPrint(r.id),
          },
          {
            key: "delete",
            label: "Delete",
            icon: <TrashIcon />,
            tone: "danger",
            permission: "wallet.viewAll",
            hidden: (r) => !ELIGIBLE.delete(r),
            onSelect: (row) => setConfirm({ rows: [row], action: "delete" }),
          },
        ]}
      />

      {/* Compact, read-only. Every value is already on the row — no fetch, no
          settlement breakdown; that lives on the order page. */}
      <Modal
        open={details !== null}
        onClose={() => setDetails(null)}
        size="xl"
        title={
          <span className="flex items-center gap-2">
            Transaction #{details?.id}
            {details && (
              <Pill tone={WALLET_STATUS_TONE[details.status]}>{details.status}</Pill>
            )}
          </span>
        }
        footer={
          pe.editing ? (
            pe.footer
          ) : (
            <div className="flex w-full items-center justify-between gap-2">
              <Button size="sm" variant="outline" onClick={() => setDetails(null)}>
                {t("common.close")}
              </Button>
              {payment?.canEdit && (
                <Button size="sm" onClick={pe.start}>
                  Edit
                </Button>
              )}
            </div>
          )
        }
      >
        {details && pe.editing && pe.body}
        {details && !pe.editing && (
          // Two sides, always: the transaction's own facts on the left; the
          // wallet balance before/after (and a withdrawal / invoice payment's
          // details, when it is one) on the right.
          <div className="grid gap-5 md:grid-cols-2">
          <div className="grid grid-cols-2 content-start gap-x-4 gap-y-3">
            <Field label="User" value={details.userLabel ?? `#${details.userId}`} />
            <Field
              label="Order ID"
              value={
                details.orderId ? (
                  <button
                    type="button"
                    className="font-semibold tabular-nums text-[var(--color-primary)] hover:underline"
                    onClick={() => {
                      setDetails(null);
                      router.push(`/orders/${details.orderId}`);
                    }}
                  >
                    #{details.orderId}
                  </button>
                ) : (
                  "—"
                )
              }
            />
            <div className="col-span-2">
              <Field label="Label" value={details.label} />
            </div>
            <Field
              label="Amount"
              value={
                <span className="tabular-nums">
                  {formatMoney(details.grossSrc ?? details.grossBase, details.currencyCode ?? "USD")}
                  <span className="ms-1 text-[11px] text-[var(--text-faint)]">
                    ({formatUsd(details.grossBase)})
                  </span>
                </span>
              }
            />
            <Field label="Type" value={details.docType} />
            <Field label="Source" value={details.kind} />
            <Field label="Epoch" value={details.epoch ?? "—"} />
            <Field
              label="Created"
              value={new Date(details.createdAt).toLocaleString()}
            />
            <Field
              label="Decided"
              value={details.decidedAt ? new Date(details.decidedAt).toLocaleString() : "—"}
            />
            {details.note && !payment && (
              <div className="col-span-2">
                <Field label="Note" value={details.note} />
              </div>
            )}
          </div>
          <div className="flex flex-col gap-3 self-start">
            {detail && (
              <section className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
                <h4 className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
                  Wallet balance
                </h4>
                <BalanceDetails balance={detail.balance} row={detail.row} />
              </section>
            )}
            <ManualDetails row={details} />
            {payment && (
              <section className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
                <h4 className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
                  {payment.direction === "withdrawal"
                    ? "Withdrawal details"
                    : "Invoice payment details"}
                </h4>
                <PaymentDetails payment={payment} />
              </section>
            )}
          </div>
          </div>
        )}
      </Modal>

      {creating && (
        <NewTransactionDialog
          canMerchant={canMerchant}
          canTrader={canTrader}
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            refresh();
          }}
        />
      )}

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        tone={confirm ? META[confirm.action].tone : "default"}
        title={confirm ? META[confirm.action].title : ""}
        confirmLabel={confirm ? META[confirm.action].verb : undefined}
        t={t}
        body={
          confirm ? (
            confirm.rows.length === 1 ? (
              <>
                {META[confirm.action].verb} transaction <b>#{confirm.rows[0].id}</b>
                {confirm.action === "delete" ? (
                  <>
                    {" "}— removed permanently. Balances are <b>not</b> changed.
                  </>
                ) : (
                  <>.</>
                )}
                {eligibleCount === 0 && (
                  <div className="mt-1 text-[var(--text-faint)]">
                    This row does not qualify — nothing will happen.
                  </div>
                )}
              </>
            ) : (
              <>
                {META[confirm.action].verb} <b>{eligibleCount}</b> of{" "}
                {confirm.rows.length} selected transaction
                {confirm.rows.length === 1 ? "" : "s"}
                {skippedCount > 0 && (
                  <>
                    {" "}— <b>{skippedCount}</b>{" "}
                    {skippedCount === 1 ? "does" : "do"} not qualify and will be
                    skipped
                  </>
                )}
                .
                {skippedCount > 0 && (
                  <span className="mt-2 block">{skipReasons(confirm.rows, confirm.action)}</span>
                )}
                {confirm.action === "delete" && (
                  <div className="mt-1">
                    Deleted rows are gone permanently; balances are{" "}
                    <b>not</b> changed.
                  </div>
                )}
              </>
            )
          ) : null
        }
        onConfirm={runConfirmed}
      />
    </div>
  );
}
