"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { SearchSelectField } from "@/components/form/Field";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchUsers } from "@/lib/api/admin";
import {
  deleteCustomPlatform,
  saveCustomPlatform,
  type CpLocale,
  type CustomPlatform,
} from "@/lib/api/customPlatform";
import { card, input, label } from "./shared";

const LOCALES: Array<[CpLocale, string]> = [
  ["en", "English"],
  ["ar", "Arabic"],
  ["ru", "Russian"],
];

export function PlatformForm({
  platform,
  onClose,
  onSaved,
  onDeleted,
}: {
  platform: CustomPlatform | null;
  onClose: () => void;
  onSaved: (p: CustomPlatform) => void;
  onDeleted: () => void;
}) {
  const [name, setName] = React.useState(platform?.name ?? "");
  const [baseUrl, setBaseUrl] = React.useState(platform?.baseUrl ?? "");
  const [locale, setLocale] = React.useState<CpLocale>(platform?.locale ?? "en");
  const [headers, setHeaders] = React.useState<{ key: string; value: string; masked?: string }[]>(
    platform?.headers.map((h) => ({ key: h.key, value: "", masked: h.masked })) ?? [],
  );
  const [busy, setBusy] = React.useState(false);
  const [marketerId, setMarketerId] = React.useState(platform?.marketerId ?? "");
  const [marketerLabel, setMarketerLabel] = React.useState(platform?.marketerName ?? "");
  const [merchants, setMerchants] = React.useState<Array<{ value: string; label: string }>>([]);
  const [searching, setSearching] = React.useState(false);

  const findMerchants = React.useCallback((text: string): void => {
    setSearching(true);
    const q = new URLSearchParams({ page: "1", perPage: "30", date: "all" });
    q.append("roleKeys", "merchant");
    if (text.trim()) q.set("search", text.trim());
    fetchUsers(q)
      .then((p) => setMerchants(p.rows.map((m) => ({ value: m.id, label: m.username ?? m.email }))))
      .catch(() => setMerchants([]))
      .finally(() => setSearching(false));
  }, []);
  React.useEffect(() => findMerchants(""), [findMerchants]);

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
        baseUrl,
        locale,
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
        <div className="sm:col-span-2 sm:max-w-sm">
          <SearchSelectField
            label="Merchant"
            name="marketerId"
            required
            value={marketerId}
            onChange={(v) => {
              setMarketerId(v);
              setMarketerLabel(merchants.find((m) => m.value === v)?.label ?? "");
            }}
            options={merchants}
            onSearch={findMerchants}
            searching={searching}
            selectedLabel={marketerLabel}
            placeholder="Search merchants…"
          />
        </div>
        <div>
          <label className={label} htmlFor="cp-name">
            Store name <span className="text-danger">*</span>
          </label>
          <input id="cp-name" className={input} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="cp-url">
            Base URL <span className="text-danger">*</span>
          </label>
          <input
            id="cp-url"
            className={input}
            required
            type="url"
            maxLength={500}
            placeholder="https://api.example.com"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
          />
        </div>
        <div>
          <label className={label} htmlFor="cp-locale">
            Title / description language <span className="text-danger">*</span>
          </label>
          <select id="cp-locale" className={input} value={locale} onChange={(e) => setLocale(e.target.value as CpLocale)}>
            {LOCALES.map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        </div>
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

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" loading={busy}>
          Save
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        {platform && (
          <Button type="button" size="sm" variant="danger" className="ms-auto" onClick={remove}>
            Delete store
          </Button>
        )}
      </div>
    </form>
  );
}