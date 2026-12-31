"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { Num, Pill } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { notify, popup } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  deleteIntakeJobs,
  fetchIntakeJob,
  fetchIntakeJobs,
  retryIntakeJobs,
  INTAKE_SOURCE_LABEL,
  INTAKE_STATUS_TONE,
  type IntakeJobDetail,
  type IntakeJobRow,
  type IntakeJobSource,
  type IntakeJobStatus,
} from "@/lib/api/intake";
import { fetchMerchantOptions, type MerchantOption } from "@/lib/api/admin";
import { fetchOrderMarketers } from "@/lib/api/orders";

/**
 * Stores → Integration Intake (047).
 *
 * The queue behind every inbound-order door — Shopify, EasyOrder, a custom
 * platform, a Google Sheet. The page answers, in order:
 *
 *   1. IS ANYTHING STUCK?   → the Dead count in the heading, and the red pills
 *   2. WHY DID IT FAIL?     → the Last error column, and the full attempt log
 *                             in the row dialog
 *   3. FIX IT               → Retry (after attaching a SKU, un-pausing a
 *                             connection…) or Delete, one row or many
 *
 * Staff only. Guarded server-side by `integrations.viewAll`; the nav entry
 * carries the same gate.
 */

const SOURCES: IntakeJobSource[] = [
  "shopify",
  "easy_order",
  "custom",
  "google_sheet",
  "excel",
];
const STATUSES: IntakeJobStatus[] = ["pending", "retrying", "dead", "done", "ignored"];

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function shortIso(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export default function IntegrationIntakePage() {
  const router = useAppRouter();
  const detail = useRowDialog<IntakeJobRow>();
  const [detailData, setDetailData] = React.useState<IntakeJobDetail | null>(
    null,
  );
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [tallies, setTallies] = React.useState({ pending: 0, retrying: 0, dead: 0 });

  const bump = () => setRefreshKey((k) => k + 1);

  const load = React.useCallback(async (q: URLSearchParams) => {
    const page = await fetchIntakeJobs(q);
    setTallies({
      pending: page.pendingCount,
      retrying: page.retryingCount,
      dead: page.deadCount,
    });
    return page;
  }, []);

  const openDetail = React.useCallback(
    (row: IntakeJobRow) => {
      detail.show(row);
      setDetailData(null);
      setDetailLoading(true);
      fetchIntakeJob(row.id)
        .then(setDetailData)
        .catch((e) => notify.error(friendlyMessage(e).message))
        .finally(() => setDetailLoading(false));
    },
    [detail],
  );

  const doRetry = React.useCallback(
    async (ids: string[]) => {
      const ok = await popup.confirm({
        title: "Retry now?",
        message:
          ids.length === 1
            ? "Reset this job to pending and process it immediately."
            : `Reset ${ids.length} jobs to pending and process them now.`,
        confirmText: "Retry",
      });
      if (!ok) return;
      try {
        const n = await retryIntakeJobs(ids);
        notify.success(`${n} job${n === 1 ? "" : "s"} re-queued.`);
        bump();
      } catch (e) {
        notify.error(friendlyMessage(e).message);
      }
    },
    [],
  );

  const doDelete = React.useCallback(async (ids: string[]) => {
    const ok = await popup.confirm({
      type: "error",
      title: "Delete permanently?",
      message:
        ids.length === 1
          ? "This removes the job and its raw payload. It cannot be undone."
          : `Permanently delete ${ids.length} jobs and their payloads.`,
      confirmText: "Delete",
    });
    if (!ok) return;
    try {
      const n = await deleteIntakeJobs(ids);
      notify.success(`${n} job${n === 1 ? "" : "s"} deleted.`);
      bump();
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    }
  }, []);

  const columns: Array<Column<IntakeJobRow>> = React.useMemo(
    () => [
      {
        key: "event",
        primary: true,
        label: "Connection",
        // The raw event id is noise here — it lives in the row dialog.
        render: (r) => (
          <span className="text-xs">{r.integrationLabel ?? r.integrationId}</span>
        ),
      },
      {
        key: "source",
        label: "Source",
        // Same shape as the Integrations page: platform pill, then where the
        // lead came from (opens in a new tab).
        render: (r) => (
          <span className="flex flex-col items-start gap-1">
            <Pill tone="info">{INTAKE_SOURCE_LABEL[r.source]}</Pill>
            {r.sourceUrl ? (
              <a
                href={r.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-xs text-[var(--text-body)] underline-offset-2 hover:underline"
                title={r.sourceUrl}
              >
                {r.source === "google_sheet" ? "Open sheet" : hostOf(r.sourceUrl)}
              </a>
            ) : null}
          </span>
        ),
      },
      {
        key: "merchant",
        label: "Merchant",
        render: (r) => (
          <span className="text-xs">{r.userName ?? "—"}</span>
        ),
      },
      {
        key: "status",
        label: "Status",
        render: (r) => (
          <Pill tone={INTAKE_STATUS_TONE[r.status]}>{r.status}</Pill>
        ),
      },
      {
        key: "attempts",
        label: "Tries",
        align: "end",
        secondary: true,
        render: (r) => (
          <Num>
            {r.attempts}/{r.maxAttempts}
          </Num>
        ),
      },
      {
        key: "lastError",
        label: "Last error",
        render: (r) =>
          r.lastError ? (
            <span
              className="line-clamp-2 text-xs text-danger"
              title={r.lastError}
            >
              {r.lastError}
            </span>
          ) : (
            <span className="text-xs text-[var(--text-body)]">—</span>
          ),
      },
      {
        key: "nextAttemptAt",
        label: "Next try",
        secondary: true,
        render: (r) =>
          r.status === "retrying" ? (
            <span className="text-xs">{shortIso(r.nextAttemptAt)}</span>
          ) : (
            <span className="text-xs text-[var(--text-body)]">—</span>
          ),
      },
      {
        key: "orderId",
        label: "Order",
        render: (r) =>
          r.orderId ? (
            <button
              type="button"
              className="text-xs text-primary-600 underline dark:text-primary-300"
              onClick={() => router.push(`/orders?search=${encodeURIComponent(String(r.orderId))}&open=1`)}
            >
              #{r.orderId}
            </button>
          ) : (
            <span className="text-xs text-[var(--text-body)]">—</span>
          ),
      },
      {
        key: "createdAt",
        label: "Received",
        secondary: true,
        render: (r) => <span className="text-xs">{shortIso(r.createdAt)}</span>,
      },
    ],
    [router],
  );

  // Merchant filter — server-searched, preloaded list as fallback (same as
  // the Integrations page).
  const [merchants, setMerchants] = React.useState<MerchantOption[]>([]);
  React.useEffect(() => {
    fetchMerchantOptions()
      .then(setMerchants)
      .catch(() => setMerchants([]));
  }, []);
  const merchantLabels = React.useRef(new Map<string, string>());
  const loadMerchants = React.useCallback(
    async (q: string) => {
      const remember = (id: string, label: string) => {
        merchantLabels.current.set(id, label);
        return { value: id, label };
      };
      try {
        const rows = await fetchOrderMarketers(q);
        return rows.map((m) => remember(m.id, m.label));
      } catch {
        const ql = q.trim().toLowerCase();
        return merchants
          .filter((m) => !ql || m.label.toLowerCase().includes(ql))
          .slice(0, 50)
          .map((m) => remember(m.id, m.label));
      }
    },
    [merchants],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      {
        key: "search",
        label: "Search",
        kind: "search",
        placeholder: "event id or order id…",
      },
      {
        key: "status",
        label: "Status",
        kind: "select",
        options: STATUSES.map((v) => ({ value: v, label: v })),
      },
      {
        key: "source",
        label: "Source",
        kind: "select",
        options: SOURCES.map((v) => ({
          value: v,
          label: INTAKE_SOURCE_LABEL[v],
        })),
      },
      {
        key: "integrationId",
        label: "Connection",
        kind: "search",
        placeholder: "integration id (7 digits)",
      },
      {
        key: "userId",
        label: "Merchant",
        kind: "asyncselect",
        loadOptions: loadMerchants,
        resolveLabel: (v: string) =>
          merchantLabels.current.get(v) ??
          merchants.find((m) => m.id === v)?.label,
        placeholder: "Merchant",
      },
    ],
    [loadMerchants, merchants],
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Integration Intake</h1>
        <Pill tone="info">{tallies.pending} pending</Pill>
        <Pill tone="warning">{tallies.retrying} retrying</Pill>
        <Pill tone="danger">{tallies.dead} dead</Pill>
      </div>

      <DataTable<IntakeJobRow>
        title="Integration Intake"
        hideHeader
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={load}
        showDate={false}
        refreshKey={refreshKey}
        bulkActions={[
          {
            key: "retry",
            label: "Retry selected",
            onSelect: (rows) => void doRetry(rows.map((r) => r.id)),
            permission: "integrations.viewAll",
          },
          {
            key: "delete",
            label: "Delete selected",
            tone: "danger",
            onSelect: (rows) => void doDelete(rows.map((r) => r.id)),
            permission: "integrations.viewAll",
          },
        ]}
        rowActions={[
          {
            key: "view",
            label: "View",
            icon: null,
            tone: "primary",
            onSelect: openDetail,
            permission: "integrations.viewAll",
          },
          {
            key: "retry",
            label: "Retry",
            icon: null,
            tone: "info",
            onSelect: (r) => void doRetry([r.id]),
            hidden: (r) => r.status === "done" || r.status === "ignored",
            permission: "integrations.viewAll",
          },
          {
            key: "delete",
            label: "Delete",
            icon: null,
            tone: "danger",
            onSelect: (r) => void doDelete([r.id]),
            permission: "integrations.viewAll",
          },
        ]}
      />

      <Modal
        open={detail.open}
        onClose={detail.close}
        size="lg"
        loading={detailLoading}
        title={`Job ${detail.row?.id ?? ""}`}
        description={
          detail.row
            ? `${INTAKE_SOURCE_LABEL[detail.row.source]} · ${
                detail.row.integrationLabel ?? detail.row.integrationId
              } · ${detail.row.status}`
            : undefined
        }
        footer={
          detail.row ? (
            <div className="flex justify-end gap-2">
              {detail.row.status !== "done" && detail.row.status !== "ignored" && (
                <Button
                  variant="primary"
                  onClick={() => {
                    const id = detail.row!.id;
                    detail.close();
                    void doRetry([id]);
                  }}
                >
                  Retry
                </Button>
              )}
              <Button variant="outline" onClick={detail.close}>
                Close
              </Button>
            </div>
          ) : null
        }
      >
        {detailData ? (
          <div className="flex flex-col gap-4 text-sm">
            <section>
              <h3 className="mb-1 font-medium">Event ID</h3>
              <p className="break-all font-mono text-xs">
                {detail.row?.eventId || "—"}
              </p>
            </section>

            <section>
              <h3 className="mb-1 font-medium">Attempt log</h3>
              {detailData.attemptLog.length === 0 ? (
                <p className="text-[var(--text-body)]">
                  No failures recorded yet.
                </p>
              ) : (
                <ol className="flex flex-col gap-1">
                  {detailData.attemptLog.map((a) => (
                    <li
                      key={a.attempt}
                      className="rounded border border-[var(--border)] px-2 py-1"
                    >
                      <span className="font-mono text-xs text-[var(--text-body)]">
                        #{a.attempt} · {shortIso(a.at)}
                      </span>
                      <div className="text-danger">{a.error}</div>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            {detailData.headers.length > 0 && (
              <section>
                <h3 className="mb-1 font-medium">Headers</h3>
                <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5 font-mono text-xs">
                  {detailData.headers.map((h) => (
                    <React.Fragment key={h.name}>
                      <dt className="text-[var(--text-body)]">{h.name}</dt>
                      <dd className="break-all">{h.value}</dd>
                    </React.Fragment>
                  ))}
                </dl>
              </section>
            )}

            <section>
              <h3 className="mb-1 font-medium">Raw payload</h3>
              <pre className="max-h-80 overflow-auto rounded bg-[var(--surface-2)] p-2 text-xs">
                {detailData.rawPayload}
              </pre>
            </section>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
