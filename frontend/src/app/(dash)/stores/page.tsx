"use client";

import * as React from "react";
import { Check, ExternalLink, Power, Receipt, ShieldAlert, Store as StoreIcon } from "lucide-react";
import { DataTable } from "@/components/table/DataTable";
import { DateCell, Num, Pill } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchStores, setStoreActive, setStoreTrusted, type StoreRow } from "@/lib/api/landing";
import { PlanDialog } from "@/components/store-hub/SubscriptionTab";
import { StoreSafetyPanel } from "@/components/store-hub/StoreSafetyPanel";

/**
 * Stores (staff) — every merchant's store, the same table as every other
 * list in the dashboard. A row opens that store's hub (`/stores/<merchant>`),
 * the exact screen the merchant sees as "My store"; "Create store" runs the
 * same onboarding for a merchant who has none yet.
 */
export default function StoresPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const toggle = useRowDialog<StoreRow>();
  const plan = useRowDialog<StoreRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [safetyOpen, setSafetyOpen] = React.useState(false);

  const columns: Array<Column<StoreRow>> = React.useMemo(
    () => [
      {
        key: "store",
        label: t("hub.list.store"),
        primary: true,
        render: (r) => (
          <span className="flex items-center gap-2.5">
            {r.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={r.logoUrl} alt="" className="h-9 w-9 shrink-0 rounded-[var(--radius-sm)] border border-[var(--border)] bg-white object-contain p-0.5" />
            ) : (
              <span
                className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-sm)] text-sm font-bold text-white"
                style={{ background: r.brandColor }}
              >
                {r.name.slice(0, 1)}
              </span>
            )}
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{r.name}</span>
              <span className="truncate text-xs text-[var(--text-body)]">/s/{r.slug}</span>
            </span>
          </span>
        ),
      },
      {
        key: "merchant",
        label: t("col.merchant"),
        secondary: true,
        render: (r) => <span className="text-xs text-[var(--text-body)]">{r.merchantName ?? "—"}{r.countryName ? ` · ${r.countryName}` : ""}</span>,
      },
      {
        key: "products",
        label: t("hub.tab.products"),
        secondary: true,
        render: (r) => (
          <span className="flex items-center gap-1.5 text-xs">
            <Num>{r.livePages}</Num> {t("lp.status.approved")}
            {r.pendingPages ? (
              <Pill tone="warning">
                {r.pendingPages} {t("lp.status.pending")}
              </Pill>
            ) : null}
          </span>
        ),
      },
      {
        key: "status",
        label: t("col.status"),
        // Same vocabulary as products: In review = not public, Approved = live.
        render: (r) =>
          r.active ? (
            <Pill tone="success">{t("lp.status.approved")}</Pill>
          ) : (
            <Pill tone="warning">{t("lp.status.pending")}</Pill>
          ),
      },
      {
        key: "created",
        label: t("col.created"),
        secondary: true,
        render: (r) => <DateCell iso={r.createdAt} />,
      },
    ],
    [t],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: t("hub.list.search") },
      {
        key: "active",
        label: t("col.status"),
        kind: "select",
        options: [
          { value: "1", label: t("lp.status.approved") },
          { value: "0", label: t("lp.status.pending") },
        ],
      },
    ],
    [t],
  );

  return (
    <>
      <DataTable<StoreRow>
        title={t("nav.allStores")}
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={fetchStores}
        showDate={false}
        refreshKey={refreshKey}
        headerActions={[
          {
            key: "create",
            label: t("hub.list.create"),
            href: "/stores/create",
            variant: "primary",
            permission: "landing-pages.manage",
          },
          {
            key: "safety",
            label: t("hub.abuse.title"),
            icon: <ShieldAlert className="h-4 w-4" />,
            variant: "outline",
            onSelect: () => setSafetyOpen(true),
          },
        ]}
        rowActions={[
          {
            key: "approve",
            label: t("act.approve"),
            icon: <Check className="h-4 w-4" />,
            tone: "success",
            hidden: (r) => r.active,
            onSelect: async (r) => {
              try {
                await setStoreActive(r.merchantId, true, r.id);
                notify.success(t("store.approved"));
                setRefreshKey((k) => k + 1);
              } catch (e) {
                notify.error(friendlyMessage(e).message);
              }
            },
            permission: "landing-pages.review",
          },
          {
            key: "open",
            label: t("act.edit"),
            icon: <StoreIcon className="h-4 w-4" />,
            tone: "primary",
            hidden: (r) => r.active,
            onSelect: (r) => router.push(`/stores/${r.merchantId}?store=${r.id}`),
          },
          {
            key: "subscription",
            label: t("hub.tab.subscription"),
            icon: <Receipt className="h-4 w-4" />,
            tone: "warning",
            hidden: (r) => r.active,
            onSelect: plan.show,
            permission: "landing-pages.review",
          },
          {
            key: "view",
            label: t("act.view"),
            icon: <ExternalLink className="h-4 w-4" />,
            tone: "success",
            hidden: (r) => !r.active || !r.publicUrl,
            onSelect: (r) => window.open(r.publicUrl!, "_blank", "noopener,noreferrer"),
          },
          {
            key: "open-m",
            label: t("act.edit"),
            icon: <StoreIcon className="h-4 w-4" />,
            tone: "primary",
            menu: true,
            hidden: (r) => !r.active,
            onSelect: (r) => router.push(`/stores/${r.merchantId}?store=${r.id}`),
          },
          {
            key: "trust",
            label: t("store.trust.grant"),
            icon: <Check className="h-4 w-4" />,
            tone: "success",
            menu: true,
            hidden: (r) => !r.active || Boolean(r.trusted),
            onSelect: async (r) => {
              try {
                await setStoreTrusted(r.merchantId, true, r.id);
                notify.success(t("store.trust.granted"));
                setRefreshKey((k) => k + 1);
              } catch (e) {
                notify.error(friendlyMessage(e).message);
              }
            },
            permission: "landing-pages.review",
          },
          {
            key: "untrust",
            label: t("store.trust.revoke"),
            icon: <Check className="h-4 w-4" />,
            tone: "success",
            menu: true,
            hidden: (r) => !r.active || !r.trusted,
            onSelect: async (r) => {
              try {
                await setStoreTrusted(r.merchantId, false, r.id);
                notify.success(t("store.trust.revoked"));
                setRefreshKey((k) => k + 1);
              } catch (e) {
                notify.error(friendlyMessage(e).message);
              }
            },
            permission: "landing-pages.review",
          },
          {
            key: "subscription-m",
            label: t("hub.tab.subscription"),
            icon: <Receipt className="h-4 w-4" />,
            tone: "warning",
            menu: true,
            hidden: (r) => !r.active,
            onSelect: plan.show,
            permission: "landing-pages.review",
          },
          {
            key: "disable",
            label: t("act.disable"),
            icon: <Power className="h-4 w-4" />,
            tone: "danger",
            hidden: (r) => !r.active,
            onSelect: toggle.show,
            permission: "landing-pages.review",
          },
        ]}
      />
      <ConfirmDialog
        open={toggle.open}
        onClose={toggle.close}
        tone="danger"
        title={t("store.disable")}
        body={toggle.row ? `/s/${toggle.row.slug} — ${t("store.disableBody")}` : ""}
        confirmLabel={t("act.disable")}
        t={t}
        onConfirm={async () => {
          if (!toggle.row) return;
          await setStoreActive(toggle.row.merchantId, false, toggle.row.id);
          notify.success(t("store.saved"));
          setRefreshKey((k) => k + 1);
        }}
      />
      {plan.row ? (
        <PlanDialog
          merchantId={plan.row.merchantId}
          storeName={plan.row.name}
          open={plan.open}
          onClose={plan.close}
          onSaved={() => setRefreshKey((k) => k + 1)}
        />
      ) : null}
      <Modal open={safetyOpen} onClose={() => setSafetyOpen(false)} title={t("hub.abuse.title")} size="xl">
        <StoreSafetyPanel />
      </Modal>
    </>
  );
}
