"use client";

import * as React from "react";
import { Pill } from "@/components/table/cells";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { notify } from "@/lib/notify";
import { generateAndCopy } from "@/lib/generateAndCopy";
import { friendlyMessage } from "@/lib/useResource";
import { fetchOrderMarketers, type OrderMarketerOption } from "@/lib/api/orders";
import { fetchApiLogs, generateApiKey, setApiKeyLimit, type ApiKeyRow, type ApiLogRow } from "@/lib/api/apiAccess";

export function GenerateDialog({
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
      onCreated(await generateAndCopy(generateApiKey(m.id), (k) => k));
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

export function SecretDialog({ secret, onClose }: { secret: string | null; onClose: () => void }) {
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

export function LimitDialog({ row, onClose, onSaved }: { row: ApiKeyRow | null; onClose: () => void; onSaved: () => void }) {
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

export function LogsDialog({
  row,
  onClose,
  load,
}: {
  row: ApiKeyRow | null;
  onClose: () => void;
  /** Merchant scope: replaces the staff query. */
  load?: (page: number) => Promise<{ rows: ApiLogRow[]; pageInfo: { total: number; totalPages: number } }>;
}) {
  const [page, setPage] = React.useState(1);
  const [data, setData] = React.useState<{ rows: ApiLogRow[]; total: number; pages: number } | null>(null);
  React.useEffect(() => setPage(1), [row]);
  React.useEffect(() => {
    if (!row) return;
    setData(null);
    (load ? load(page) : fetchApiLogs(row.id, page))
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
