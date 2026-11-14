"use client";

import * as React from "react";
import { KeyPanel } from "@/components/api-access/KeyPanel";
import { PlatformForm } from "@/components/custom-platform/PlatformForm";
import { ProductsPanel } from "@/components/custom-platform/ProductsPanel";
import { WebhookPanel } from "@/components/custom-platform/WebhookPanel";
import { LogsDialog } from "@/components/api-access/dialogs";
import { Button } from "@/components/ui/Button";
import { fetchMyApiLogs } from "@/lib/api/apiManager";
import { DocumentationDialog } from "./DocumentationDialog";
import type { ApiKeyRow } from "@/lib/api/apiAccess";
import type { CustomPlatform } from "@/lib/api/customPlatform";
import { InsertOrderPanel } from "./InsertOrderPanel";
import { MerchantKeyCard, MerchantStoreForm } from "./MerchantSettings";

type Tab = "settings" | "feed" | "insert" | "status";
const subscribeHash = (cb: () => void): (() => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};
const readHash = (): string => window.location.hash.slice(1);

const TABS: Array<[Tab, string]> = [
  ["settings", "Settings"],
  ["feed", "Products Feed"],
  ["insert", "Insert Order"],
  ["status", "Order Status"],
];

/**
 * The four API Manager tabs, shared by staff (`/website-integration/api-access/…`) and
 * the merchant (`/api-manager`). `staff` decides which panels render: staff get the full
 * admin panels; a merchant gets Regenerate/Delete on the key, the store form, and
 * read-only status + "Send test request" on the feed and webhook. Server rules are the
 * real gate — hiding a control here is never the only protection.
 */
export function ApiManagerShell({
  staff,
  merchantId,
  merchantName,
  apiKey,
  stores,
  onChanged,
}: {
  staff: boolean;
  merchantId: string | null;
  merchantName: string | null;
  apiKey: ApiKeyRow | null;
  stores: CustomPlatform[];
  onChanged: () => void;
}) {
  // The active tab lives in the URL hash (#feed …) so a refresh or a shared link keeps it.
  const hash = React.useSyncExternalStore(subscribeHash, readHash, () => "");
  const tab: Tab = TABS.some(([k]) => k === hash) ? (hash as Tab) : "settings";
  const setTab = (k: Tab): void => {
    if (window.location.hash !== `#${k}`) window.location.hash = k;
  };
  const [logs, setLogs] = React.useState(false);
  const [docs, setDocs] = React.useState(false);
  const [storeId, setStoreId] = React.useState<number | "new" | null>(null);
  const store = storeId === "new" ? null : (stores.find((s) => s.id === storeId) ?? stores[0] ?? null);

  const addStore = (
    <div className="space-y-2">
      <p className="text-sm text-[var(--text-body)]">{staff ? "This merchant has no store yet." : "Set up your store first (Settings tab)."}</p>
      <Button size="sm" onClick={() => { setStoreId("new"); setTab("settings"); }}>
        {staff ? "Add store" : "Go to Settings"}
      </Button>
    </div>
  );

  const title = stores.map((s) => s.name).join(", ") || merchantName || "API Manager";

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="min-w-0 truncate text-xl font-semibold">{title}</h1>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!apiKey}
            title={apiKey ? undefined : "No API key yet — logs appear once a key is issued"}
            onClick={() => setLogs(true)}
          >
            Logs
          </Button>
          <Button size="sm" variant="accent" onClick={() => setDocs(true)}>
            Documentation
          </Button>
        </div>
      </div>
      <nav className="mb-4 flex flex-wrap gap-1 border-b border-[var(--border)]" aria-label="Sections">
        {TABS.map(([k, name]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            aria-current={tab === k ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${
              tab === k ? "border-primary-500 font-medium" : "border-transparent text-[var(--text-body)] hover:text-[var(--text-strong,inherit)]"
            }`}
          >
            {name}
          </button>
        ))}
      </nav>

      {staff && stores.length > 1 && (tab === "feed" || tab === "status") && (
        <label className="mb-3 flex items-center gap-2 text-sm">
          Store
          <select
            className="h-9 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2"
            value={store?.id ?? ""}
            onChange={(e) => setStoreId(Number(e.target.value))}
          >
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {tab === "settings" && (
        <div className="space-y-4">
          {staff ? (
            <KeyPanel merchantId={merchantId} merchantName={merchantName} apiKey={apiKey} onChanged={onChanged} />
          ) : (
            <MerchantKeyCard apiKey={apiKey} onChanged={onChanged} />
          )}
          {staff ? (
            storeId === "new" || store ? (
              <PlatformForm
                key={storeId === "new" ? "new" : store?.id}
                platform={storeId === "new" ? null : store}
                defaultMerchant={merchantId ? { id: merchantId, label: merchantName ?? "" } : undefined}
                onClose={() => setStoreId(null)}
                onSaved={(p) => {
                  setStoreId(p.id);
                  onChanged();
                }}
                onDeleted={() => {
                  setStoreId(null);
                  onChanged();
                }}
              />
            ) : (
              addStore
            )
          ) : (
            <MerchantStoreForm key={store?.id ?? "new"} store={store} onSaved={() => onChanged()} onDeleted={onChanged} />
          )}
        </div>
      )}

      {tab === "feed" &&
        (store ? <ProductsPanel key={store.id} platform={store} staff={staff} /> : addStore)}
      {tab === "insert" && <InsertOrderPanel key={merchantId ?? "me"} merchantId={merchantId} staff={staff} />}
      {tab === "status" &&
        (store ? <WebhookPanel key={store.id} platform={store} staff={staff} /> : addStore)}
      <LogsDialog row={logs ? apiKey : null} onClose={() => setLogs(false)} load={staff ? undefined : fetchMyApiLogs} />
      <DocumentationDialog open={docs} onClose={() => setDocs(false)} />
    </>
  );
}
