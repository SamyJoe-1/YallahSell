"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, FlagCell, Num, Pill, TrashIcon } from "@/components/table/cells";
import { ImageZoom } from "@/components/ui/ImageZoom";
import type { Column, FilterDef } from "@/components/table/types";
import {
  duplicateLandingPage,
  fetchLandingPages,
  marketLabel,
  reopenLandingPage,
  reviewLandingPage,
  STATUS_LABEL,
  STATUS_TONE,
  TEMPLATE_LABEL,
  type LandingRow,
  type LandingStatus,
  type LandingTemplate,
} from "@/lib/api/landing";
import { formatMoney } from "@/lib/api/wallet";
import { fetchCountries, type AdminCountryRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useBulkArchive } from "@/components/table/useBulkArchive";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/form/Field";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";

/**
 * Stores → Landing Pages.
 *
 * One row per public selling page a seller has built on one of our products.
 * The screen answers three questions in the order people ask them:
 *
 *   1. WHAT IS IT SELLING?  → the Product column: thumbnail, the CATALOGUE
 *                             title, and under it the seller's own headline
 *                             when he has changed it. Those two diverge by
 *                             design, and showing only one of them makes the
 *                             other unfindable.
 *   2. IS IT LIVE?          → Status, where `pending` is amber because it is
 *                             not a resting state — somebody is waiting.
 *   3. WHAT DO I DO ABOUT IT? → the Action column, which is different for a
 *                             pending row and an approved one.
 *
 * The Merchant column is present only for staff. On a seller's own list every
 * row would carry his own name, which is a column of noise — the API does not
 * even send it (see `LandingService.mapRows`).
 */
export default function LandingPagesPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const me = useDashboardUser();
  const grants = me?.permissions ?? [];
  const isStaff = grants.includes("landing-pages.viewAll");
  const mayReview = grants.includes("landing-pages.review");

  const remove = useRowDialog<LandingRow>();
  const reopen = useRowDialog<LandingRow>();
  const reject = useRowDialog<LandingRow>();
  const approve = useRowDialog<LandingRow>();
  const [reason, setReason] = React.useState("");
  const [rejecting, setRejecting] = React.useState(false);
  const [countries, setCountries] = React.useState<AdminCountryRow[]>([]);
  const [refreshKey, setRefreshKey] = React.useState(0);

  const bulkArchive = useBulkArchive<LandingRow>({
    entity: "landingPage",
    permission: "landing-pages.delete",
    onDone: () => setRefreshKey((k) => k + 1),
  });

  React.useEffect(() => {
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    fetchCountries(q)
      .then((p) => setCountries(p.rows))
      .catch(() => setCountries([]));
  }, []);

  /**
   * Open the rejection dialog with an EMPTY box.
   *
   * Cleared here, at the point the dialog is opened, rather than in an effect
   * watching `reject.open`: a `setState` in an effect body is a cascading
   * render, and this is a plain event handler doing one thing. The clearing
   * itself is not cosmetic — a reason left over from the previous rejection
   * would be sent to a different seller about a different page, which is the
   * one place a stale form value does real damage.
   */
  const openReject = React.useCallback(
    (row: LandingRow) => {
      setReason("");
      reject.show(row);
    },
    [reject],
  );

  const done = React.useCallback(
    (message: string) => {
      notify.success(message);
      setRefreshKey((k) => k + 1);
    },
    [],
  );

  const columns: Array<Column<LandingRow>> = React.useMemo(
    () => [
      {
        key: "id",
        label: t("col.id"),
        primary: true,
        width: "5rem",
        render: (r) => <Num>{r.id}</Num>,
      },
      // Staff-only, and placed right after ID: the merchant is the first thing
      // staff scan for on a shared list, before the product or its status.
      ...(isStaff
        ? [
            {
              key: "merchant",
              label: t("col.merchant"),
              secondary: true,
              render: (r: LandingRow) => (
                <span className="text-xs text-[var(--text-body)]">
                  {r.merchantName ?? "—"}
                </span>
              ),
            } satisfies Column<LandingRow>,
          ]
        : []),
      {
        key: "product",
        label: t("col.product"),
        render: (r) => (
          <span className="flex items-center gap-2.5">
            {r.productThumbnail ? (
              <ImageZoom
                src={r.productThumbnail}
                alt={r.productTitle}
                className="h-10 w-10 shrink-0 rounded-[var(--radius-sm)] border border-[var(--border)] object-cover"
              />
            ) : (
              <span
                className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-faint)]"
                aria-hidden
              >
                ⬚
              </span>
            )}
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{r.productTitle}</span>
              {/* The seller's own headline, when he has rewritten it. Shown
                  only on divergence: repeating the catalogue title under
                  itself is a line of noise on every row. */}
              {r.title && r.title !== r.productTitle ? (
                <span className="truncate text-xs text-[var(--text-body)]">
                  {r.title}
                </span>
              ) : null}
            </span>
          </span>
        ),
      },
      {
        key: "country",
        label: t("col.country"),
        secondary: true,
        render: (r) => (
          <FlagCell
            code={r.countryCode}
            src={r.flagSvg ?? undefined}
            name={r.countryName}
          />
        ),
      },
      {
        key: "market",
        label: t("col.type"),
        secondary: true,
        render: (r) => (
          <Pill tone="neutral">{t(marketLabel(r.market, isStaff))}</Pill>
        ),
      },
      {
        key: "price",
        label: t("col.price"),
        align: "end",
        secondary: true,
        render: (r) =>
          r.priceFrom ? (
            <Num>{formatMoney(r.priceFrom.amount, r.priceFrom.currencyCode)}</Num>
          ) : (
            <span className="text-[var(--text-faint)]">—</span>
          ),
      },
      {
        // 083 — the funnel a seller moving off Shopify asks for first: how
        // many saw it, how many bought, and the rate between them. Last 30
        // days, from `landing_page_stats`.
        key: "funnel",
        label: t("lp.col.funnel"),
        secondary: true,
        render: (r) => {
          const cvr = r.views30d ? (r.orders30d / r.views30d) * 100 : null;
          return (
            <span className="flex flex-col items-start gap-0.5 whitespace-nowrap text-xs">
              <span>
                <Num>{r.views30d.toLocaleString()}</Num> {t("lp.funnel.views")} ·{" "}
                <Num>{r.orders30d.toLocaleString()}</Num> {t("lp.funnel.orders")}
              </span>
              <span className="flex items-center gap-1.5 text-[var(--text-body)]">
                {cvr !== null ? (
                  <span title={t("lp.funnel.cvrHint")}>
                    {t("lp.funnel.cvr")} <Num>{cvr.toFixed(1)}%</Num>
                  </span>
                ) : (
                  <span className="text-[var(--text-faint)]">—</span>
                )}
                {r.openLeads ? (
                  <a
                    href={`/landing-pages/leads?landingPageId=${r.id}&status=open`}
                    className="underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Pill tone="warning">
                      {r.openLeads} {t("lp.funnel.abandoned")}
                    </Pill>
                  </a>
                ) : null}
              </span>
            </span>
          );
        },
      },
      {
        key: "status",
        label: t("col.status"),
        render: (r) => (
          <span className="flex flex-col items-start gap-1">
            <span className="flex items-center gap-1.5">
              <Pill tone={STATUS_TONE[r.status]}>{t(STATUS_LABEL[r.status])}</Pill>
              {/* The page itself is untouched — this is about an EDIT sitting
                  on top of it, not a status the live page is in. */}
              {r.status === "approved" && r.hasDraftPending ? (
                <Pill tone="warning">{t("lp.draftPending")}</Pill>
              ) : null}
            </span>
            {/* WHY it was rejected, on the row. The seller should not have to
                open an editor to find out what to change. */}
            {r.status === "rejected" && r.rejectionReason ? (
              <span
                className="max-w-[16rem] truncate text-xs text-[var(--text-body)]"
                title={r.rejectionReason}
              >
                {r.rejectionReason}
              </span>
            ) : null}
            {r.hasDraftPending && r.draftRejectionReason ? (
              <span
                className="max-w-[16rem] truncate text-xs text-[var(--text-body)]"
                title={r.draftRejectionReason}
              >
                {r.draftRejectionReason}
              </span>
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
        key: "search",
        label: t("table.filters"),
        kind: "search",
        placeholder: "page, link, product…",
      },
      {
        key: "status",
        label: t("col.status"),
        kind: "select",
        options: (["pending", "approved", "rejected"] as LandingStatus[]).map(
          (v) => ({ value: v, label: t(STATUS_LABEL[v]) }),
        ),
      },
      {
        key: "market",
        label: t("col.market"),
        kind: "select",
        options: (["dropshipping", "wholesale"] as const).map((v) => ({
          value: v,
          label: t(marketLabel(v, isStaff)),
        })),
      },
      {
        key: "template",
        label: t("col.template"),
        kind: "select",
        options: (["card", "flyer", "editorial", "minimal"] as LandingTemplate[]).map(
          (v) => ({ value: v, label: t(TEMPLATE_LABEL[v]) }),
        ),
      },
      {
        key: "countryId",
        label: t("col.country"),
        kind: "select",
        searchable: true,
        options: countries.map((c) => ({ value: String(c.id), label: c.name })),
      },
    ],
    [t, countries, isStaff],
  );

  return (
    <>
      <DataTable<LandingRow>
        title={t("page.landingPages")}
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={fetchLandingPages}
        showDate={false}
        refreshKey={refreshKey}
        bulkActions={[bulkArchive.action]}
        headerActions={[
          {
            key: "leads",
            label: t("nav.landingLeads"),
            href: "/my-store?tab=abandoned",
            variant: "outline",
            permission: "landing-pages.view",
          },
          {
            key: "store",
            label: t("nav.myStore"),
            href: "/my-store",
            variant: "outline",
            permission: "landing-pages.view",
          },
          {
            key: "add",
            label: t("act.addLandingPage"),
            href: "/my-store/products/new",
            variant: "primary",
            permission: "landing-pages.manage",
          },
        ]}
        rowActions={[
          // ── Always visible ────────────────────────────────────────────────
          // View opens the live page; Delete stays its own button. RowActionGroup
          // always pins tone "danger" to the trailing edge of the pill (least
          // likely spot for a mis-click), so the rendered order is View | Options
          // | Delete regardless of this array's order. Every status movement
          // plus Edit collapses into that "Options" overflow in between, per the
          // owner's request for this table.
          {
            key: "open",
            label: t("act.view"),
            icon: <ExternalIcon />,
            tone: "success",
            hidden: (r) => r.status !== "approved" || !r.publicUrl,
            onSelect: (r) => {
              // `noopener` is not optional on a window we hand a URL a SELLER
              // chose: without it the opened page gets `window.opener` and can
              // navigate this dashboard tab somewhere else.
              window.open(r.publicUrl!, "_blank", "noopener,noreferrer");
            },
          },
          // ── Options menu ─────────────────────────────────────────────────
          {
            key: "approve",
            label: t("act.approve"),
            icon: <CheckIcon />,
            tone: "success",
            menu: true,
            // Either a fresh submission waiting on its first review, OR a
            // pending EDIT sitting on top of an already-live page.
            hidden: (r) =>
              !mayReview || !(r.status === "pending" || (r.status === "approved" && r.hasDraftPending)),
            onSelect: approve.show,
            permission: "landing-pages.review",
          },
          {
            key: "reject",
            label: t("act.reject"),
            icon: <CrossIcon />,
            tone: "danger",
            menu: true,
            hidden: (r) =>
              !mayReview || !(r.status === "pending" || (r.status === "approved" && r.hasDraftPending)),
            onSelect: openReject,
            permission: "landing-pages.review",
          },
          {
            key: "reopen",
            label: t("act.sendToReview"),
            icon: <UndoIcon />,
            tone: "warning",
            menu: true,
            hidden: (r) => r.status !== "approved" || !mayReview,
            onSelect: reopen.show,
            permission: "landing-pages.review",
          },
          {
            key: "edit",
            label: t("act.edit"),
            icon: <EditIcon />,
            tone: "primary",
            menu: true,
            onSelect: (r) => router.push(`/my-store/products/${r.id}/edit`),
            permission: "landing-pages.manage",
          },
          {
            // 083 — A/B testing: a second angle on the same offer. The copy is
            // new content on a new URL, so it starts in review.
            key: "duplicate",
            label: t("act.duplicate"),
            icon: <CopyIcon />,
            tone: "primary",
            menu: true,
            onSelect: async (r) => {
              try {
                const copy = await duplicateLandingPage(r.id);
                done(t("lp.duplicated").replace("{slug}", `/lp/${copy.slug}`));
              } catch (e) {
                const { message, reference } = friendlyMessage(e);
                notify.error(message, { reference: reference ?? undefined });
              }
            },
            permission: "landing-pages.manage",
          },
          {
            key: "leads",
            label: t("nav.landingLeads"),
            icon: <ExternalIcon />,
            tone: "primary",
            menu: true,
            onSelect: (r) => router.push(`/landing-pages/leads?landingPageId=${r.id}`),
            permission: "landing-pages.view",
          },
          {
            key: "archive",
            label: t("act.delete"),
            icon: <TrashIcon />,
            tone: "danger",
            onSelect: remove.show,
            permission: "landing-pages.delete",
          },
        ]}
      />

      {/*
        Archiving a landing page takes a LIVE URL off the public web. The shared
        dialog is right here because the page IS soft-deleted (cascade plan
        `landingPage`), so its promise — restorable from Archive — is true.
      */}
      <ArchiveDialog
        entity="landingPage"
        id={remove.row?.id ?? null}
        name={remove.row?.title ?? ""}
        open={remove.open}
        onClose={remove.close}
        onDone={() => {
          remove.close();
          setRefreshKey((k) => k + 1);
        }}
      />
      {bulkArchive.dialog}

      <ConfirmDialog
        open={approve.open}
        onClose={approve.close}
        tone="default"
        title={t(approve.row?.hasDraftPending ? "lp.approve.draftTitle" : "lp.approve.title")}
        body={t(approve.row?.hasDraftPending ? "lp.approve.draftBody" : "lp.approve.body").replace(
          "{slug}",
          approve.row ? `/lp/${approve.row.slug}` : "",
        )}
        confirmLabel={t("act.approve")}
        t={t}
        onConfirm={async () => {
          if (!approve.row) return;
          const wasDraft = approve.row.hasDraftPending;
          await reviewLandingPage(approve.row.id, "approved");
          done(t(wasDraft ? "lp.draftApproved" : "lp.approved"));
        }}
      />

      {/*
        Sending a live page back is the one act here that costs the seller money
        while it happens — his ads keep spending at a URL that has stopped
        resolving. The dialog says so rather than asking "are you sure?".
      */}
      <ConfirmDialog
        open={reopen.open}
        onClose={reopen.close}
        tone="danger"
        title={t("lp.reopen.title")}
        body={t("lp.reopen.body")}
        confirmLabel={t("act.sendToReview")}
        t={t}
        onConfirm={async () => {
          if (!reopen.row) return;
          await reopenLandingPage(reopen.row.id);
          done(t("lp.reopened"));
        }}
      />

      {/*
        Rejection is its own modal and not a ConfirmDialog, because it CARRIES a
        payload: the reason. The server refuses a reasonless rejection
        (`ck_lp_rejected`) — a seller who is told "no" and not "why" opens a
        support ticket instead of fixing the page.
      */}
      <Modal
        open={reject.open}
        onClose={reject.close}
        title={t(reject.row?.hasDraftPending ? "lp.reject.draftTitle" : "lp.reject.title")}
        size="sm"
      >
        <div className="flex flex-col gap-4">
          <TextField
            label={t("lp.reject.reason")}
            name="reason"
            required
            multiline
            rows={4}
            maxLength={500}
            autoFocus
            value={reason}
            onChange={setReason}
            hint={t("lp.reject.hint")}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={reject.close}>
              {t("act.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={rejecting}
              disabled={reason.trim().length < 3}
              onClick={async () => {
                if (!reject.row) return;
                const wasDraft = reject.row.hasDraftPending;
                setRejecting(true);
                try {
                  await reviewLandingPage(
                    reject.row.id,
                    "rejected",
                    reason.trim(),
                  );
                  reject.close();
                  done(t(wasDraft ? "lp.draftRejected" : "lp.rejected"));
                } catch (e) {
                  const { message, reference } = friendlyMessage(e);
                  notify.error(message, { reference: reference ?? undefined });
                } finally {
                  setRejecting(false);
                }
              }}
            >
              {t("act.reject")}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

/* ── Icons ─────────────────────────────────────────────────────────────────
   Inline and 16px, matching `table/cells`. A shared icon package for five
   glyphs would be a dependency for nothing. */

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden>
      <path
        d="m4.5 10.5 3.5 3.5 7.5-8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CrossIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden>
      <path
        d="M5.5 5.5l9 9m0-9l-9 9"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function UndoIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden>
      <path
        d="M7 4L3.5 7.5 7 11M3.5 7.5H12a4.5 4.5 0 0 1 0 9H7"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden>
      <rect x="7" y="7" width="10" height="10" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M13 7V4.5A1.5 1.5 0 0 0 11.5 3h-7A1.5 1.5 0 0 0 3 4.5v7A1.5 1.5 0 0 0 4.5 13H7" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function ExternalIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden>
      <path
        d="M11 3h6v6M17 3l-8 8M15 12v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
