"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, EyeIcon, Num, Pill, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchOrderMarketers, type OrderMarketerOption } from "@/lib/api/orders";
import {
  deleteApiKey,
  fetchApiKeys,
  fetchApiLogs,
  generateApiKey,
  regenerateApiKey,
  setApiKeyEnabled,
  setApiKeyLimit,
  setApiKeyMarketplace,
  unblockApiKey,
  type ApiKeyRow,
  type ApiLogRow,
} from "@/lib/api/apiAccess";

/**
 * Website Integration → API Access. One key per merchant for the public REST
 * API. The plaintext is shown ONCE (SecretDialog) and is unrecoverable; losing
 * it means Regenerate. Server enforces everything — this page only drives it.
 */
export default function ApiAccessPage() {
  const { t } = useI18n();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);

  const [genOpen, setGenOpen] = React.useState(false);
  const [secret, setSecret] = React.useState<string | null>(null);
  const logs = useRowDialog<ApiKeyRow>();
  const limit = useRowDialog<ApiKeyRow>();
  const regen = useRowDialog<ApiKeyRow>();
  const del = useRowDialog<ApiKeyRow>();

  const run = React.useCallback(
    async (fn: () => Promise<void>, ok: string): Promise<void> => {
      try {
        await fn();
        notify.success(ok);
        refresh();
      } catch (e) {
        const { message, reference } = friendlyMessage(e);
        notify.error(message, { reference: reference ?? undefined });
      }
    },
    [refresh],
  );

  const columns: Array<Column<ApiKeyRow>> = React.useMemo(
    () => [
      {
        key: "merchant",
        primary: true,
        label: "Merchant",
        sortable: true,
        render: (k) => (
          <span className="flex flex-col">
            <span className="font-medium">{k.merchantName}</span>
            <span className="text-xs text-[var(--text-muted)]">#{k.merchantId}</span>
          </span>
        ),
      },
      { key: "key", label: "Key", secondary: true, render: (k) => <Num>ysk_••••{k.keyLast4}</Num> },
      {
        key: "state",
        label: "Status",
        render: (k) =>
          k.blocked ? (
            <Pill tone="danger">blocked</Pill>
          ) : k.enabled ? (
            <Pill tone="success">active</Pill>
          ) : (
            <Pill tone="neutral">disabled</Pill>
          ),
      },
      {
        key: "mkt",
        label: "Catalogue API",
        secondary: true,
        render: (k) => <Pill tone={k.canMarketplace ? "info" : "neutral"}>{k.canMarketplace ? "allowed" : "off"}</Pill>,
      },
      {
        key: "hourlyLimit",
        label: "This hour",
        sortable: true,
        align: "end",
        secondary: true,
        
        render: (k) => (
          <Num>
            {k.usedThisHour} / {k.hourlyLimit}
          </Num>
        ),
      },
      {
        key: "lastUsedAt",
        label: "Last used",
        secondary: true,
        sortable: true,
        render: (k) => <span className="text-xs">{k.lastUsedAt ? k.lastUsedAt.slice(0, 16).replace("T", " ") : "never"}</span>,
      },
      {
        key: "createdAt",
        label: "Created",
        secondary: true,
        sortable: true,
        render: (k) => <span className="text-xs">{k.createdAt.slice(0, 10)}</span>,
      },
    ],
    [],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "merchant, id, key tail…" },
      { key: "enabled", label: "Enabled", kind: "bool" },
      { key: "marketplace", label: "Catalogue API", kind: "bool" },
    ],
    [t],
  );

  return (
    <>
      <DataTable<ApiKeyRow>
        title="API Access"
        columns={columns}
        filters={filters}
        rowKey={(k) => k.id}
        load={fetchApiKeys}
        showDate={false}
        refreshKey={refreshKey}
        headerActions={[
          { key: "gen", label: "Generate key", permission: "api-access.manage", onSelect: () => setGenOpen(true) },
        ]}
        rowActions={[
          { key: "logs", label: "Logs", icon: <EyeIcon />, tone: "primary", onSelect: logs.show, permission: "api-access.manage" },
          {
            key: "toggle",
            label: "Enable / Disable",
            icon: <EditIcon />,
            tone: "secondary",
            menu: true,
            onSelect: (k) =>
              void run(() => setApiKeyEnabled(k.id, !k.enabled), k.enabled ? "Key disabled" : "Key enabled"),
            permission: "api-access.manage",
          },
          {
            key: "mkt",
            label: "Toggle catalogue API",
            icon: <EditIcon />,
            tone: "info",
            menu: true,
            onSelect: (k) =>
              void run(() => setApiKeyMarketplace(k.id, !k.canMarketplace), "Catalogue access updated"),
            permission: "api-access.manage",
          },
          { key: "limit", label: "Set call limit", icon: <EditIcon />, tone: "info", menu: true, onSelect: limit.show, permission: "api-access.manage" },
          {
            key: "unblock",
            label: "Unblock / reset usage",
            icon: <EditIcon />,
            tone: "success",
            menu: true,
            onSelect: (k) => void run(() => unblockApiKey(k.id), "Usage reset"),
            permission: "api-access.manage",
          },
          { key: "regen", label: "Regenerate", icon: <EditIcon />, tone: "warning", menu: true, onSelect: regen.show, permission: "api-access.manage" },
          { key: "del", label: "Delete", icon: <TrashIcon />, tone: "danger", onSelect: del.show, permission: "api-access.manage" },
        ]}
      />

      <GenerateDialog
        open={genOpen}
        onClose={() => setGenOpen(false)}
        onCreated={(key) => {
          setGenOpen(false);
          setSecret(key);
          refresh();
        }}
      />
      <SecretDialog secret={secret} onClose={() => setSecret(null)} />
      <LimitDialog row={limit.open ? limit.row : null} onClose={limit.close} onSaved={refresh} />
      <LogsDialog row={logs.open ? logs.row : null} onClose={logs.close} />

      <ConfirmDialog
        open={regen.open}
        onClose={regen.close}
        t={t}
        tone="default"
        title="Regenerate key"
        body={`The current key of ${regen.row?.merchantName ?? ""} stops working. The new key is shown once.`}
        confirmLabel="Regenerate"
        onConfirm={async () => {
          if (regen.row) setSecret(await regenerateApiKey(regen.row.id));
          refresh();
        }}
      />
      <ConfirmDialog
        open={del.open}
        onClose={del.close}
        t={t}
        title="Delete key"
        body={`${del.row?.merchantName ?? ""} loses API access immediately. Their log history is kept.`}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (del.row) await deleteApiKey(del.row.id);
          refresh();
        }}
      />
    </>
  );
}

function GenerateDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (key: string) => void;
}) {
  const [q, setQ] = React.useState("");
  const [opts, setOpts] = React.useState<OrderMarketerOption[]>([]);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    const h = setTimeout(() => {
      fetchOrderMarketers(q, 10).then(setOpts).catch(() => setOpts([]));
    }, 250);
    return () => clearTimeout(h);
  }, [q, open]);

  const pick = async (m: OrderMarketerOption): Promise<void> => {
    setBusy(true);
    try {
      onCreated(await generateApiKey(m.id));
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} busy={busy} title="Generate key" description="One key per merchant. Pick the merchant.">
      <Input label="Merchant" value={q} onChange={(e) => setQ(e.target.value)} placeholder="name, username or id" />
      <ul className="mt-3 max-h-64 divide-y divide-[var(--border)] overflow-y-auto rounded border border-[var(--border)]">
        {opts.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() => void pick(m)}
              className="w-full px-3 py-2 text-start text-sm hover:bg-[var(--surface-muted)]"
            >
              {m.label}
            </button>
          </li>
        ))}
        {opts.length === 0 && <li className="px-3 py-2 text-sm text-[var(--text-muted)]">No merchants</li>}
      </ul>
    </Modal>
  );
}

function SecretDialog({ secret, onClose }: { secret: string | null; onClose: () => void }) {
  return (
    <Modal
      open={secret !== null}
      onClose={onClose}
      title="Copy the key now"
      description="This is the only time it is shown. It cannot be recovered — if lost, regenerate."
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <code className="block break-all rounded bg-[var(--surface-muted)] p-3 text-sm select-all">{secret}</code>
      <div className="mt-3">
        <Button
          variant="outline"
          onClick={() => {
            if (secret) void navigator.clipboard.writeText(secret).then(() => notify.success("Copied"));
          }}
        >
          Copy
        </Button>
      </div>
    </Modal>
  );
}

function LimitDialog({ row, onClose, onSaved }: { row: ApiKeyRow | null; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = React.useState("20");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (row) setV(String(row.hourlyLimit));
  }, [row]);
  const n = Number(v);
  const valid = Number.isInteger(n) && n >= 1 && n <= 100000;
  return (
    <Modal
      open={row !== null}
      onClose={onClose}
      busy={busy}
      title="Calls per hour"
      description={row?.merchantName}
      footer={
        <Button
          disabled={!valid || busy}
          onClick={async () => {
            if (!row) return;
            setBusy(true);
            try {
              await setApiKeyLimit(row.id, n);
              notify.success("Limit saved");
              onSaved();
              onClose();
            } catch (e) {
              const { message, reference } = friendlyMessage(e);
              notify.error(message, { reference: reference ?? undefined });
            } finally {
              setBusy(false);
            }
          }}
        >
          Save
        </Button>
      }
    >
      <Input label="Calls per hour *" type="number" min={1} max={100000} value={v} onChange={(e) => setV(e.target.value)} error={valid ? undefined : "1 – 100000"} />
    </Modal>
  );
}

function LogsDialog({ row, onClose }: { row: ApiKeyRow | null; onClose: () => void }) {
  const [page, setPage] = React.useState(1);
  const [data, setData] = React.useState<{ rows: ApiLogRow[]; total: number; pages: number } | null>(null);
  React.useEffect(() => setPage(1), [row]);
  React.useEffect(() => {
    if (!row) return;
    setData(null);
    fetchApiLogs(row.id, page)
      .then((r) => setData({ rows: r.rows, total: r.pageInfo.total, pages: r.pageInfo.totalPages }))
      .catch(() => setData({ rows: [], total: 0, pages: 1 }));
  }, [row, page]);
  return (
    <Modal
      open={row !== null}
      onClose={onClose}
      size="xl"
      title="Call logs"
      description={row ? `${row.merchantName} · ysk_••••${row.keyLast4}` : undefined}
      loading={row !== null && data === null}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-start text-xs text-[var(--text-muted)]">
            <tr>
              <th className="p-2 text-start">When</th>
              <th className="p-2 text-start">Endpoint</th>
              <th className="p-2 text-start">Status</th>
              <th className="p-2 text-start">ms</th>
              <th className="p-2 text-start">IP</th>
              <th className="p-2 text-start">Query</th>
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((l) => (
              <tr key={l.id} className="border-t border-[var(--border)]">
                <td className="p-2 whitespace-nowrap">{l.createdAt.slice(0, 19).replace("T", " ")}</td>
                <td className="p-2">{l.endpoint}</td>
                <td className="p-2">
                  <Pill tone={l.status < 400 ? "success" : l.status < 500 ? "warning" : "danger"}>{l.status}</Pill>
                </td>
                <td className="p-2">{l.latencyMs}</td>
                <td className="p-2">{l.ip}</td>
                <td className="max-w-[18rem] truncate p-2 text-xs" title={l.query ?? ""}>{l.query ?? "—"}</td>
              </tr>
            ))}
            {data && data.rows.length === 0 && (
              <tr><td colSpan={6} className="p-4 text-center text-[var(--text-muted)]">No calls yet</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {data && data.pages > 1 && (
        <div className="mt-3 flex items-center justify-between text-sm">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</Button>
          <span>{page} / {data.pages} · {data.total}</span>
          <Button variant="outline" size="sm" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}
    </Modal>
  );
}
