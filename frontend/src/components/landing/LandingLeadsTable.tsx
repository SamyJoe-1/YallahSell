"use client";

import * as React from "react";
import Link from "next/link";
import { DataTable } from "@/components/table/DataTable";
import { Num, Pill } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  convertLandingLead,
  dismissLandingLead,
  fetchLandingLeads,
  type LandingLead,
  type LandingLeadStatus,
} from "@/lib/api/landing";

const STATUS_TONE: Record<LandingLeadStatus, "warning" | "success" | "neutral"> = {
  open: "warning",
  converted: "success",
  dismissed: "neutral",
};
const STATUS_KEY: Record<LandingLeadStatus, MessageKey> = {
  open: "lp.lead.open",
  converted: "lp.lead.converted",
  dismissed: "lp.lead.dismissed",
};

/**
 * Abandoned checkouts (083): visitors who typed a phone number into a landing
 * form and left without ordering. The cheapest lead a seller will ever get —
 * he already paid for the click — so the screen is built around calling them:
 * the phone is a `tel:` link and a WhatsApp link, and a lead whose form was
 * complete converts to a real order in one click (same pricing, same ladder,
 * same idempotency key as the form itself).
 */
export function LandingLeadsTable({
  landingPageId,
  merchantId,
  embedded = false,
}: {
  landingPageId?: string;
  /** 085 — staff viewing one merchant's store in the hub. */
  merchantId?: string;
  /** 085 — inside the My Store hub: no page title, no back link. */
  embedded?: boolean;
}) {
  const { t } = useI18n();
  const router = useAppRouter();
  const me = useDashboardUser();
  const isStaff = (me?.permissions ?? []).includes("landing-pages.viewAll");
  const convert = useRowDialog<LandingLead>();
  const [refreshKey, setRefreshKey] = React.useState(0);

  const load = React.useCallback(
    (q: URLSearchParams) => {
      if (landingPageId) q.set("landingPageId", landingPageId);
      if (merchantId) q.set("merchantId", merchantId);
      return fetchLandingLeads(q);
    },
    [landingPageId, merchantId],
  );

  const columns: Array<Column<LandingLead>> = React.useMemo(
    () => [
      {
        key: "createdAt",
        label: t("col.updated"),
        primary: true,
        render: (r) => (
          <span className="text-xs">{new Date(r.updatedAt).toLocaleString()}</span>
        ),
      },
      ...(isStaff
        ? [
            {
              key: "merchant",
              label: t("col.merchant"),
              secondary: true,
              render: (r: LandingLead) => <span className="text-xs">{r.merchantName ?? "—"}</span>,
            } satisfies Column<LandingLead>,
          ]
        : []),
      {
        key: "customer",
        label: t("lp.lead.customer"),
        render: (r) => {
          const digits = r.phone.replace(/\D/g, "");
          return (
            <span className="flex flex-col gap-0.5">
              <span className="font-medium">{r.fullName || t("lp.lead.noName")}</span>
              <span className="flex items-center gap-2 text-xs">
                <a href={`tel:+${digits}`} className="underline" dir="ltr">
                  {r.phone}
                </a>
                <a
                  href={`https://wa.me/${digits}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#128c7e] underline"
                >
                  WhatsApp
                </a>
              </span>
            </span>
          );
        },
      },
      {
        key: "page",
        label: t("lp.lead.page"),
        secondary: true,
        render: (r) => (
          <span className="flex flex-col gap-0.5 text-xs">
            <span className="max-w-[16rem] truncate font-medium">{r.pageTitle}</span>
            <span className="text-[var(--text-body)]">/lp/{r.pageSlug}</span>
          </span>
        ),
      },
      {
        key: "where",
        label: t("lp.lead.address"),
        secondary: true,
        render: (r) => (
          <span className="flex max-w-[16rem] flex-col gap-0.5 text-xs">
            <span>{r.city || "—"}</span>
            {r.address ? <span className="truncate text-[var(--text-body)]">{r.address}</span> : null}
          </span>
        ),
      },
      {
        key: "qty",
        label: t("lp.lead.qty"),
        align: "end",
        secondary: true,
        render: (r) => (
          <span className="flex flex-col items-end text-xs">
            <Num>{r.quantity}</Num>
            {r.varietyCode ? <span className="text-[var(--text-body)]">{r.varietyCode}</span> : null}
          </span>
        ),
      },
      {
        key: "status",
        label: t("col.status"),
        render: (r) => (
          <span className="flex flex-col items-start gap-1">
            <Pill tone={STATUS_TONE[r.status]}>{t(STATUS_KEY[r.status])}</Pill>
            {r.orderId ? (
              <Link href={`/orders/${r.orderId}`} className="text-xs underline">
                #{r.orderId}
              </Link>
            ) : null}
          </span>
        ),
      },
    ],
    [t, isStaff],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      {
        key: "status",
        label: t("col.status"),
        kind: "select",
        options: (["open", "converted", "dismissed"] as LandingLeadStatus[]).map((v) => ({
          value: v,
          label: t(STATUS_KEY[v]),
        })),
      },
    ],
    [t],
  );

  const fail = (e: unknown) => {
    const { message, reference } = friendlyMessage(e);
    notify.error(message, { reference: reference ?? undefined });
  };

  return (
    <>
      <DataTable<LandingLead>
        title={t("nav.landingLeads")}
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={load}
        showDate={false}
        refreshKey={refreshKey}
        emptyHint={t("lp.lead.empty")}
        hideHeader={embedded}
        headerActions={
          embedded ? [] : [{ key: "back", label: t("nav.myStore"), href: "/my-store", variant: "outline" }]
        }
        rowActions={[
          {
            key: "convert",
            label: t("lp.lead.convert"),
            icon: <CartIcon />,
            tone: "success",
            hidden: (r) => r.status !== "open",
            onSelect: convert.show,
            permission: "landing-pages.manage",
          },
          {
            key: "dismiss",
            label: t("lp.lead.dismiss"),
            icon: <CrossIcon />,
            tone: "secondary",
            menu: true,
            hidden: (r) => r.status !== "open",
            onSelect: async (r) => {
              try {
                await dismissLandingLead(r.id);
                notify.success(t("lp.lead.dismissedToast"));
                setRefreshKey((k) => k + 1);
              } catch (e) {
                fail(e);
              }
            },
            permission: "landing-pages.manage",
          },
          {
            key: "order",
            label: t("lp.lead.viewOrder"),
            icon: <CartIcon />,
            tone: "primary",
            hidden: (r) => !r.orderId,
            onSelect: (r) => router.push(`/orders/${r.orderId}`),
          },
        ]}
      />

      <ConfirmDialog
        open={convert.open}
        onClose={convert.close}
        tone="default"
        title={t("lp.lead.convertTitle")}
        body={t("lp.lead.convertBody")}
        confirmLabel={t("lp.lead.convert")}
        t={t}
        onConfirm={async () => {
          if (!convert.row) return;
          try {
            const orderId = await convertLandingLead(convert.row.id);
            notify.success(t("lp.lead.convertedToast").replace("{id}", orderId));
            setRefreshKey((k) => k + 1);
          } catch (e) {
            fail(e);
          }
        }}
      />
    </>
  );
}

function CartIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden>
      <path
        d="M2.5 3.5h2l1.8 9h9l1.7-6.5H6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="16" r="1.2" fill="currentColor" />
      <circle cx="14.5" cy="16" r="1.2" fill="currentColor" />
    </svg>
  );
}

function CrossIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden>
      <path d="M5.5 5.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
