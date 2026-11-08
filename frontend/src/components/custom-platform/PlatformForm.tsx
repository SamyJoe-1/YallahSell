"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Field, INPUT } from "@/components/orders/ui";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchOrderMarketers } from "@/lib/api/orders";
import {
  deleteCustomPlatform,
  fetchSigningSecret,
  saveCustomPlatform,
  type CustomPlatform,
} from "@/lib/api/customPlatform";
import { NO_URL, card, input, label, realUrl } from "./shared";


export function PlatformForm({
  platform,
  onClose,
  onSaved,
  onDeleted,
  defaultMerchant,
}: {
  /** Pre-selects the merchant of a NEW store (opened from a merchant's Manage page). */
  defaultMerchant?: { id: string; label: string };
  platform: CustomPlatform | null;
  onClose: () => void;
  onSaved: (p: CustomPlatform) => void;
  onDeleted: () => void;
}) {
  const [name, setName] = React.useState(platform?.name ?? "");
  const [baseUrl, setBaseUrl] = React.useState(realUrl(platform?.baseUrl ?? ""));
  const [headers, setHeaders] = React.useState<{ key: string; value: string; masked?: string }[]>(
    platform?.headers.map((h) => ({ key: h.key, value: "", masked: h.masked })) ?? [],
  );
  const [busy, setBusy] = React.useState(false);
  const [marketerId, setMarketerId] = React.useState(platform?.marketerId ?? defaultMerchant?.id ?? "");
  const [marketerLabel, setMarketerLabel] = React.useState(platform?.marketerName ?? defaultMerchant?.label ?? "");
  const [merchants, setMerchants] = React.useState<Array<{ id: string; label: string }>>([]);

  // Same server-searched merchant picker as Orders → Create.
  const findMerchants = React.useCallback((text: string): void => {
    fetchOrderMarketers(text)
      .then(setMerchants)
      .catch(() => setMerchants([]));
  }, []);
  React.useEffect(() => findMerchants(""), [findMerchants]);

  // An integration belongs to ONE merchant: once it has one (or is opened from
  // that merchant's page) the merchant is fixed. Only an unlinked store picks one.
  const lockMerchant = Boolean(platform?.marketerId || defaultMerchant);

  const [signing, setSigning] = React.useState<string | null>(null);
  const revealSigning = async (): Promise<void> => {
    if (!platform) return;
    try {
      setSigning(await fetchSigningSecret(platform.id));
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    }
  };

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!marketerId) {
      notify.error("Pick the merchant this store belongs to.");
      return;
    }
    setBusy(true);
    try {
      const p = await saveCustomPlatform({
        id: platform?.id,
        name,
        baseUrl: baseUrl.trim() || NO_URL,
        locale: platform?.locale ?? "en",
        marketerId,
        headers: headers.filter((h) => h.key.trim()).map(({ key, value }) => ({ key, value })),
      });
      notify.success("Store saved");
      onSaved(p);
    } catch (e2) {
      notify.error(friendlyMessage(e2).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (): Promise<void> => {
    if (!platform || !window.confirm(`Delete "${platform.name}"? Its daily push stops.`)) return;
    try {
      await deleteCustomPlatform(platform.id);
      notify.success("Store deleted");
      onDeleted();
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    }
  };

  return (
    <form onSubmit={submit} className={`${card} mb-4 space-y-4`}>
      <h2 className="font-semibold">{platform ? "Edit store" : "Add store"}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {!lockMerchant && (
          <div>
          <Field label="Merchant" required>
            <Select
              placeholder="Pick a merchant"
              onInputChange={(q, meta) => {
                if (meta.action === "input-change") findMerchants(q);
              }}
              value={marketerId ? { value: marketerId, label: marketerLabel } : null}
              onChange={(o) => {
                setMarketerId(o?.value ?? "");
                setMarketerLabel(o?.label ?? "");
              }}
              options={merchants.map((m) => ({ value: m.id, label: m.label }))}
            />
          </Field>
          </div>
        )}
        <Field label="Store name" required>
          <input className={INPUT} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        {platform && (
          <Field label="Base URL">
            <input
              className={INPUT}
              type="url"
              maxLength={500}
              placeholder="https://api.example.com (https only)"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
            />
          </Field>
        )}
      </div>

      {platform && (
        <>
      <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium">Signing secret</span>
          <Button type="button" size="sm" variant="outline" onClick={() => (signing ? setSigning(null) : void revealSigning())}>
            {signing ? "Hide" : "Show"}
          </Button>
        </div>
        <p className="mt-1 text-xs text-[var(--text-body)]">
          Every request we send carries X-Yallahsell-Timestamp and X-Yallahsell-Signature (HMAC-SHA256 of
          &quot;timestamp.body&quot;). The receiver verifies it with this secret and rejects old timestamps.
        </p>
        {signing && <code className="mt-2 block break-all rounded bg-[var(--surface-muted)] p-2 text-xs select-all">{signing}</code>}
      </div>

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
        {headers.length === 0 && <p className="text-xs text-[var(--text-body)]">No credentials. Add one if their API needs a key.</p>}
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

        </>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" loading={busy}>
          Save
        </Button>
        {!platform && (
          <Button type="button" size="sm" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        )}
        {platform && (
          <Button type="button" size="sm" variant="danger" className="ms-auto" onClick={remove}>
            Delete store
          </Button>
        )}
      </div>
    </form>
  );
}