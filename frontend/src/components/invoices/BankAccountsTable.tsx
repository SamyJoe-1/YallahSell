"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { Pill, EditIcon, TrashIcon } from "@/components/table/cells";
import { Icon } from "@/components/shell/icons";
import type { Column, FilterDef } from "@/components/table/types";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { BankAccountModal } from "@/components/invoices/BankAccountModal";
import {
  deleteBankAccount,
  fetchBankAccounts,
  setPrimaryBankAccount,
  type BankAccountRow,
} from "@/lib/api/invoices";

/**
 * Finance → Bank Accounts (046) — shared by the admin page (`scope="admin"`,
 * with the Merchant column + picker) and the merchant page (`scope="self"`).
 * The server scopes every read and write; `scope` only drives what shows.
 */
export function BankAccountsTable({ scope }: { scope: "admin" | "self" | "agency" }) {
  const owned = scope !== "self"; // admin and agency see the Merchant column
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = () => setRefreshKey((k) => k + 1);
  const [editing, setEditing] = React.useState<BankAccountRow | "new" | null>(
    null,
  );
  const [removing, setRemoving] = React.useState<BankAccountRow | null>(null);

  // `?add=1` (the payment dialog's "Add" link) opens the new-account form once.
  React.useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("add") !== "1") return;
    url.searchParams.delete("add");
    window.history.replaceState(null, "", url);
    Promise.resolve().then(() => setEditing("new"));
  }, []);

  async function makePrimary(r: BankAccountRow): Promise<void> {
    try {
      await setPrimaryBankAccount(r.id);
      notify.success(`"${r.bankName}" is now the primary account.`);
      refresh();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    }
  }

  const columns: Array<Column<BankAccountRow>> = React.useMemo(() => {
    const cols: Array<Column<BankAccountRow>> = [];
    if (owned) {
      cols.push({
        key: "merchant",
        primary: true,
        label: "Merchant",
        width: "13rem",
        render: (r) => (
          <span className="text-[13px] font-semibold text-[var(--text-heading)]">
            {r.userLabel ?? `#${r.userId}`}
          </span>
        ),
      });
    }
    cols.push(
      {
        key: "bankName",
        primary: scope === "self",
        label: "Bank name",
        render: (r) => <span className="text-[13px]">{r.bankName}</span>,
      },
      {
        key: "fields",
        label: "Account detail",
        width: "18rem",
        render: (r) => {
          const first = r.fields[0];
          if (!first)
            return <span className="text-[13px] text-[var(--text-faint)]">—</span>;
          return (
            <span
              className="break-words text-[13px] tabular-nums"
              title={r.fields.map((f) => `${f.key}: ${f.value}`).join("\n")}
            >
              <span className="text-[var(--text-muted)]" dir="auto">{first.key}: </span>
              <bdi>{first.value}</bdi>
              {r.fields.length > 1 && (
                <span className="ms-1.5 text-[11px] text-[var(--text-faint)]">
                  +{r.fields.length - 1}
                </span>
              )}
            </span>
          );
        },
      },
      {
        key: "country",
        label: "Country",
        width: "9rem",
        render: (r) =>
          r.countryName ? (
            <span className="text-[13px]">{r.countryName}</span>
          ) : (
            <span className="text-[13px] text-[var(--text-faint)]">—</span>
          ),
      },
      {
        key: "primary",
        label: "Primary",
        width: "8rem",
        render: (r) =>
          r.isPrimary ? (
            <Pill tone="success">primary</Pill>
          ) : (
            <span className="text-[13px] text-[var(--text-faint)]">—</span>
          ),
      },
    );
    return cols;
  }, [scope]);

  const filters: FilterDef[] = React.useMemo(
    () =>
      owned
        ? [
            {
              key: "search",
              label: "Filters",
              kind: "search",
              placeholder: "merchant id or bank…",
            },
          ]
        : [],
    [scope],
  );

  return (
    <>
      <DataTable<BankAccountRow>
        title={scope === "admin" ? "Bank Accounts" : "Bank accounts"}
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={fetchBankAccounts}
        refreshKey={refreshKey}
        showDate={false}
        exportKind={scope === "admin" ? "bank-accounts" : undefined}
        emptyHint="No bank accounts yet."
        headerActions={[
          {
            key: "add",
            label: "Add account",
            variant: "primary",
            onSelect: () => setEditing("new"),
          },
        ]}
        rowActions={[
          {
            key: "primary",
            label: "Set primary",
            icon: <Icon name="check" size={15} />,
            tone: "info",
            hidden: (r) => scope === "agency" || r.isPrimary,
            onSelect: (r) => void makePrimary(r),
          },
          {
            key: "edit",
            label: "Edit",
            icon: <EditIcon />,
            tone: "primary",
            onSelect: (r) => setEditing(r),
          },
          {
            key: "delete",
            label: "Delete",
            icon: <TrashIcon />,
            tone: "danger",
            hidden: () => scope === "agency",
            onSelect: (r) => setRemoving(r),
          },
        ]}
      />

      <BankAccountModal
        open={editing !== null}
        scope={scope}
        row={editing === "new" ? null : editing}
        onClose={() => setEditing(null)}
        onDone={() => {
          setEditing(null);
          refresh();
        }}
      />

      <DeleteDialog
        row={removing}
        onClose={() => setRemoving(null)}
        onDone={() => {
          setRemoving(null);
          refresh();
        }}
      />
    </>
  );
}

function DeleteDialog({
  row,
  onClose,
  onDone,
}: {
  row: BankAccountRow | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  async function confirm(): Promise<void> {
    if (!row) return;
    setBusy(true);
    try {
      await deleteBankAccount(row.id);
      notify.success("Account deleted.");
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
      open={row !== null}
      onClose={onClose}
      busy={busy}
      size="sm"
      tone="danger"
      title="Delete bank account"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => void confirm()}
            loading={busy}
          >
            Delete
          </Button>
        </div>
      }
    >
      {row && (
        <p className="text-sm">
          Delete <strong>{row.bankName}</strong>
          {row.fields[0] && (
            <span className="break-all" dir="auto">
              {" "}
              ({row.fields[0].key}: {row.fields[0].value})
            </span>
          )}
          ? Past payments keep their record — only the account is removed.
        </p>
      )}
    </Modal>
  );
}
