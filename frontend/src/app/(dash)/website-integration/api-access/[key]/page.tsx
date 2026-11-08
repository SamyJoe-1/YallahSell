"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { KeyPanel } from "@/components/api-access/KeyPanel";
import { LogsDialog } from "@/components/api-access/dialogs";
import { PlatformForm } from "@/components/custom-platform/PlatformForm";
import { ProductsPanel } from "@/components/custom-platform/ProductsPanel";
import { WebhookPanel } from "@/components/custom-platform/WebhookPanel";
import { Button } from "@/components/ui/Button";
import { friendlyMessage } from "@/lib/useResource";
import { loadHubRows, type HubRow } from "@/lib/api/apiAccessHub";

const BASE = "/website-integration/api-access";
type Tab = "key" | "store" | "products" | "orders";
const TABS: Array<[Tab, string]> = [
  ["key", "API key"],
  ["store", "Store settings"],
  ["products", "Products push"],
  ["orders", "Order webhook"],
];

/** Manage one merchant's API access: the key + their Custom Platform store(s), as tabs. */
export default function ManageApiAccessPage() {
  const { key } = useParams<{ key: string }>();
  const [row, setRow] = React.useState<HubRow | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);
  const reload = React.useCallback(() => setTick((n) => n + 1), []);
  const [tab, setTab] = React.useState<Tab>("key");
  const [storeId, setStoreId] = React.useState<number | "new" | null>(null);
  const [logs, setLogs] = React.useState(false);

  React.useEffect(() => {
    let live = true;
    loadHubRows()
      .then((rows) => {
        if (!live) return;
        const found =
          rows.find((r) => r.key === key) ??
          (key.startsWith("m") ? rows.find((r) => `m${r.merchantId}` === key) : undefined);
        if (found) {
          setRow(found);
          setErr(null);
        } else setErr("Not found.");
      })
      .catch((e) => live && setErr(friendlyMessage(e).message));
    return () => {
      live = false;
    };
  }, [key, tick]);

  if (err) return <p className="text-sm text-danger">{err}</p>;
  if (!row) return <p className="text-sm text-[var(--text-body)]">Loading…</p>;

  const store =
    storeId === "new" ? null : (row.stores.find((s) => s.id === storeId) ?? row.stores[0] ?? null);

  const addStore = (
    <div className="space-y-2">
      <p className="text-sm text-[var(--text-body)]">This merchant has no store yet.</p>
      <Button
        size="sm"
        onClick={() => {
          setStoreId("new");
          setTab("store");
        }}
      >
        Add store
      </Button>
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl">
      <Link href={BASE} className="mb-2 inline-flex items-center gap-1 text-sm text-[var(--text-body)] hover:underline">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> API Access
      </Link>
      <div className="mb-1 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">
          {row.stores.map((s) => s.name).join(", ") || row.merchantName || "API access"}
        </h1>
        {row.apiKey && (
          <Button size="sm" variant="outline" onClick={() => setLogs(true)}>
            Logs
          </Button>
        )}
      </div>
      <p className="mb-4 text-xs text-[var(--text-body)]">
        Merchant: {row.merchantName ?? "— not linked —"}
        {row.merchantId ? ` · #${row.merchantId}` : ""}
      </p>
      <nav className="mb-4 flex flex-wrap gap-1 border-b border-[var(--border)]" aria-label="Sections">
        {TABS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            aria-current={tab === k ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${
              tab === k
                ? "border-primary-500 font-medium"
                : "border-transparent text-[var(--text-body)] hover:text-[var(--text-strong,inherit)]"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {row.stores.length > 1 && tab !== "key" && storeId !== "new" && (
        <label className="mb-3 flex items-center gap-2 text-sm">
          Store
          <select
            className="h-9 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2"
            value={store?.id ?? ""}
            onChange={(e) => setStoreId(Number(e.target.value))}
          >
            {row.stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {tab === "key" && (
        <KeyPanel merchantId={row.merchantId} merchantName={row.merchantName} apiKey={row.apiKey} onChanged={reload} />
      )}
      {tab === "store" &&
        (storeId === "new" || store ? (
          <PlatformForm
            key={storeId === "new" ? "new" : store?.id}
            platform={storeId === "new" ? null : store}
            defaultMerchant={row.merchantId ? { id: row.merchantId, label: row.merchantName ?? "" } : undefined}
            onClose={() => setStoreId(null)}
            onSaved={(p) => {
              setStoreId(p.id);
              reload();
            }}
            onDeleted={() => {
              setStoreId(null);
              reload();
            }}
          />
        ) : (
          addStore
        ))}
      {tab === "products" && (store ? <ProductsPanel key={store.id} platform={store} /> : addStore)}
      {tab === "orders" && (store ? <WebhookPanel key={store.id} platform={store} /> : addStore)}

      <LogsDialog row={logs ? row.apiKey : null} onClose={() => setLogs(false)} />
    </div>
  );
}
