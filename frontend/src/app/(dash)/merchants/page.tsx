"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { DateCell, EditIcon, Num, Pill, StatusPill, TwoLine } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { Avatar } from "@/components/profile/Avatar";
import { CountryFlag } from "@/lib/flag";
import { fetchAgencyMerchants, setAgencyMerchantActive, type AgencyMerchantRow } from "@/lib/api/agency-merchants";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useRowDialog } from "@/components/table/useRowDialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

/**
 * MERCHANTS (127): an agency's own merchants. Cloned from `/agents`; the server
 * scopes every call to the caller's members. No set-password (owner decision R1).
 */

function BanIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="m5.6 5.6 12.8 12.8" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  );
}

const SELF_MSG = "You cannot change access for your own account.";

const fullName = (u: AgencyMerchantRow): string =>
  `${u.firstName} ${u.lastName}`.trim() || u.username;

export default function AgencyMerchantsPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const toggleAccess = useRowDialog<AgencyMerchantRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);

  const columns: Array<Column<AgencyMerchantRow>> = React.useMemo(
    () => [
      {
        key: "id",
        primary: true,
        sortable: true,
        label: t("col.id"),
        width: "5rem",
        render: (u) => <Num>{u.id}</Num>,
      },
      {
        key: "name",
        sortable: true,
        label: t("col.user"),
        render: (u) => (
          <span className="flex min-w-0 items-center gap-2">
            <Avatar
              src={u.avatar}
              firstName={u.firstName}
              lastName={u.lastName}
              username={u.username}
              size={28}
            />
            <TwoLine
              primary={
                <span>
                  {fullName(u)}
                  {u.isSelf && (
                    <span className="ms-1.5 rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                      You
                    </span>
                  )}
                </span>
              }
              secondary={`@${u.username}`}
            />
          </span>
        ),
      },
      {
        key: "contact",
        sortable: true,
        label: t("col.contact"),
        secondary: true,
        render: (u) => (
          <span className="flex min-w-0 items-center gap-2">
            <CountryFlag code={u.countryCode} className="shrink-0 rounded-[2px] ring-1 ring-black/10 dark:ring-white/15" size={18} />
            <TwoLine
              primary={<span className="text-xs">{u.email}</span>}
              secondary={
                u.phone ? (
                  <a
                    href={`https://wa.me/${u.phone.replace(/[^\d]/g, "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="hover:text-[var(--color-primary)] hover:underline"
                    title={t("cell.whatsapp")}
                  >
                    {u.phone}
                  </a>
                ) : undefined
              }
            />
          </span>
        ),
      },
      {
        key: "status",
        sortable: true,
        label: t("col.status"),
        // A disabled account shows ONE thing, same rule as /users.
        render: (u) =>
          u.active ? <StatusPill status={u.status} /> : <Pill tone="danger">{t("users.access.disabled")}</Pill>,
      },
      {
        key: "createdAt",
        sortable: true,
        label: t("col.registered"),
        secondary: true,
        render: (u) => (
          <span className="flex flex-col leading-tight">
            <DateCell iso={u.createdAt} />
          </span>
        ),
      },
    ],
    [t],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "name, email, phone…" },
      {
        key: "active",
        label: t("col.access"),
        kind: "select",
        options: [
          { value: "true", label: t("users.access.enabled") },
          { value: "false", label: t("users.access.disabled") },
        ],
      },
    ],
    [t],
  );

  return (
    <>
      <DataTable<AgencyMerchantRow>
        title={t("nav.merchants")}
        columns={columns}
        filters={filters}
        rowKey={(u) => u.id}
        load={fetchAgencyMerchants}
        refreshKey={refreshKey}
        headerActions={[
          {
            key: "create",
            label: "Add merchant",
            permission: "agency.merchants.create",
            onSelect: () => router.push("/merchants/create"),
          },
        ]}
        rowActions={[
          {
            // This merchant's numbers: the Reports page filtered to them.
            key: "reports",
            label: "Reports",
            icon: <ChartIcon />,
            tone: "success",
            permission: "reports.viewAgency",
            onSelect: (u) => router.push(`/reports?merchantId=${u.id}`),
          },
          {
            key: "wallet",
            label: "Wallet",
            icon: <ChartIcon />,
            tone: "primary",
            permission: "wallet.viewAgency",
            onSelect: (u) => router.push(`/wallet?userId=${u.id}`),
          },
          {
            key: "edit",
            label: t("act.edit"),
            icon: <EditIcon />,
            tone: "primary",
            permission: "agency.merchants.edit",
            onSelect: (u) => router.push(`/merchants/${u.id}/edit`),
          },
          {
            key: "disable",
            label: t("act.disable"),
            icon: <BanIcon />,
            tone: "danger",
            permission: "agency.merchants.setStatus",
            // Shown on your own row too; clicking it explains instead of acting
            // (the server refuses it as well).
            onSelect: (u) => (u.isSelf ? notify.warning(SELF_MSG) : toggleAccess.show(u)),
            hidden: (u) => !u.active,
          },
          {
            key: "activate",
            label: t("act.activate"),
            icon: <CheckIcon />,
            tone: "warning",
            permission: "agency.merchants.setStatus",
            onSelect: (u) => (u.isSelf ? notify.warning(SELF_MSG) : toggleAccess.show(u)),
            hidden: (u) => u.active,
          },
        ]}
      />

      {(() => {
        const row = toggleAccess.row;
        const disabling = row?.active === true;
        const name = row ? `@${row.username}` : "";
        return (
          <ConfirmDialog
            open={toggleAccess.open}
            onClose={toggleAccess.close}
            tone={disabling ? "danger" : "default"}
            title={t(disabling ? "users.disable.title" : "users.activate.title")}
            body={t(disabling ? "users.disable.body" : "users.activate.body", { name })}
            confirmLabel={t(disabling ? "act.disable" : "act.activate")}
            t={t}
            onConfirm={async () => {
              if (!row) return;
              await setAgencyMerchantActive(row.id, !row.active);
              refresh();
            }}
          />
        );
      })()}
    </>
  );
}
