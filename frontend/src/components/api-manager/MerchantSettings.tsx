"use client";

import * as React from "react";
import { Pill } from "@/components/table/cells";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useRowDialog } from "@/components/table/useRowDialog";
import { SecretDialog } from "@/components/api-access/dialogs";
import { card, input, realUrl, NO_URL } from "@/components/custom-platform/shared";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { generateAndCopy } from "@/lib/generateAndCopy";
import { friendlyMessage } from "@/lib/useResource";
import type { ApiKeyRow } from "@/lib/api/apiAccess";
import type { CustomPlatform } from "@/lib/api/customPlatform";
import {
  deleteMyApiKey,
  deleteMyStore,
  fetchMySigningSecret,
  regenerateMyApiKey,
  saveMyStore,
} from "@/lib/api/apiManager";

const Field = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div>
    <dt className="text-xs text-[var(--text-muted)]">{k}</dt>
    <dd className="text-sm font-medium">{v}</dd>
  </div>
);

type Header = { key: string; value: string; masked?: string };

/** The merchant's one store: first-time setup (name, URL, credential headers) and later edits. */
export function MerchantStoreForm({
  store,
  onSaved,
  onDeleted,
}: {
  store: CustomPlatform | null;
  onSaved: (p: CustomPlatform) => void;
  onDeleted?: () => void;
}) {
  const [name, setName] = React.useState(store?.name ?? "");
  const [baseUrl, setBaseUrl] = React.useState(realUrl(store?.baseUrl ?? ""));
  const [headers, setHeaders] = React.useState<Header[]>(
    store?.headers.map((h) => ({ key: h.key, value: "", masked: h.masked })) ?? [],
  );
  const [busy, setBusy] = React.useState(false);
  const [signing, setSigning] = React.useState<string | null>(null);
  const del = useRowDialog<CustomPlatform>();
  const { t } = useI18n();

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    try {
      const p = await saveMyStore({
        name,
        baseUrl: baseUrl.trim() || NO_URL,
        headers: headers.filter((h) => h.key.trim()).map(({ key, value }) => ({ key, value })),
      });
      notify.success("Store saved");
      onSaved(p);
    } catch (err) {
      notify.error(friendlyMessage(err).message);
    } finally {
      setBusy(false);
    }
  };

  const reveal = async (): Promise<void> => {
    if (!store) return;
    try {
      setSigning(await fetchMySigningSecret(store.id));
    } catch (err) {
      notify.error(friendlyMessage(err).message);
    }
  };

  return (
    <form onSubmit={submit} className={`${card} space-y-4`}>
      <h2 className="font-semibold">{store ? "Store settings" : "Set up your store"}</h2>
      {!store && (
        <p className="text-sm text-[var(--text-body)]">
          This is a one-time setup — you can have only one store. You can edit it afterwards.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-body)]" htmlFor="ms-name">
            Store name
          </label>
          <input id="ms-name" className={input} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-body)]" htmlFor="ms-url">
            Base URL
          </label>
          <input
            id="ms-url"
            className={input}
            type="url"
            maxLength={500}
            placeholder="https://api.example.com (https only)"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
          />
        </div>
      </div>

      {store && (
        <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">Signing secret</span>
            <Button type="button" size="sm" variant="outline" onClick={() => (signing ? setSigning(null) : void reveal())}>
              {signing ? "Hide" : "Show"}
            </Button>
          </div>
          <p className="mt-1 text-xs text-[var(--text-body)]">
            Every request we send carries X-Yallahsell-Timestamp and X-Yallahsell-Signature (HMAC-SHA256 of
            &quot;timestamp.body&quot;). Verify it with this secret.
          </p>
          {signing && <code className="mt-2 block break-all rounded bg-[var(--surface-muted)] p-2 text-xs select-all">{signing}</code>}
        </div>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-medium">Credentials (sent as request headers)</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={headers.length >= 10}
            onClick={() => setHeaders([...headers, { key: "", value: "" }])}
          >
            Add key
          </Button>
        </div>
        {headers.length === 0 && <p className="text-xs text-[var(--text-body)]">No credentials. Add one if your API needs a key.</p>}
        <div className="space-y-2">
          {headers.map((h, i) => (
            <div key={i} className="flex gap-2">
              <input
                className={input}
                placeholder="Header name, e.g. X-Api-Key"
                aria-label="Header name"
                value={h.key}
                onChange={(e) => setHeaders(headers.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))}
              />
              <input
                className={input}
                type="password"
                autoComplete="off"
                aria-label="Header value"
                placeholder={h.masked ? `${h.masked} (leave empty to keep)` : "Value"}
                value={h.value}
                onChange={(e) => setHeaders(headers.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
              />
              <Button type="button" size="sm" variant="ghost" onClick={() => setHeaders(headers.filter((_, j) => j !== i))}>
                Remove
              </Button>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" loading={busy}>
          Save
        </Button>
        {store && (
          <Button type="button" size="sm" variant="danger" className="ms-auto" onClick={() => del.show(store)}>
            Delete store
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={del.open}
        onClose={del.close}
        t={t}
        title="Delete store"
        body={`Delete "${store?.name ?? ""}"? Its daily product push and order-status webhook stop.`}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!store) return;
          await deleteMyStore(store.id);
          onDeleted?.();
        }}
      />
    </form>
  );
}

/** The merchant's key: read-only facts + Regenerate and Delete only. No generate, no switches. */
export function MerchantKeyCard({ apiKey, onChanged }: { apiKey: ApiKeyRow | null; onChanged: () => void }) {
  const { t } = useI18n();
  const [secret, setSecret] = React.useState<string | null>(null);
  const regen = useRowDialog<ApiKeyRow>();
  const del = useRowDialog<ApiKeyRow>();

  if (!apiKey) {
    return (
      <div className={`${card} space-y-1`}>
        <h2 className="font-semibold">API key</h2>
        <p className="text-sm text-[var(--text-body)]">You have no API key. Contact support to have one issued.</p>
      </div>
    );
  }
  return (
    <div className={`${card} space-y-4`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">API key</h2>
        {apiKey.blocked ? (
          <Pill tone="danger">blocked</Pill>
        ) : apiKey.enabled ? (
          <Pill tone="success">active</Pill>
        ) : (
          <Pill tone="neutral">disabled</Pill>
        )}
      </div>
      <dl className="grid gap-3 sm:grid-cols-3">
        <Field k="Key" v={<span dir="ltr">ysk_••••{apiKey.keyLast4}</span>} />
        <Field k="Calls this hour" v={`${apiKey.usedThisHour} / ${apiKey.hourlyLimit}`} />
        <Field k="Catalogue API" v={apiKey.canMarketplace ? "allowed" : "off"} />
        <Field k="Bulk orders API" v={apiKey.canBulkOrders ? "allowed" : "off"} />
        <Field k="Last used" v={apiKey.lastUsedAt ? apiKey.lastUsedAt.slice(0, 16).replace("T", " ") : "never"} />
        <Field k="Rotated" v={apiKey.rotatedAt ? apiKey.rotatedAt.slice(0, 10) : "—"} />
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => regen.show(apiKey)}>
          Regenerate
        </Button>
        <Button size="sm" variant="danger" className="ms-auto" onClick={() => del.show(apiKey)}>
          Delete key
        </Button>
      </div>
      <SecretDialog secret={secret} onClose={() => setSecret(null)} />
      <ConfirmDialog
        open={regen.open}
        onClose={regen.close}
        t={t}
        tone="default"
        title="Regenerate key"
        body="Your current key stops working. The new key is shown once."
        confirmLabel="Regenerate"
        onConfirm={async () => {
          setSecret(await generateAndCopy(regenerateMyApiKey(), (k) => k));
          onChanged();
        }}
      />
      <ConfirmDialog
        open={del.open}
        onClose={del.close}
        t={t}
        title="Delete key"
        body="You lose API access immediately and cannot create a new key yourself — support must issue one. Your log history is kept."
        confirmLabel="Delete"
        onConfirm={async () => {
          await deleteMyApiKey();
          onChanged();
        }}
      />
    </div>
  );
}
