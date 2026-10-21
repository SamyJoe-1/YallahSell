"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  deleteCustomPlatform,
  fetchCustomPlatforms,
  fetchProductsFeed,
  fetchProductsPreview,
  fetchProductsRuns,
  PRODUCT_FIELDS,
  saveCustomPlatform,
  saveProductsFeed,
  setProductsEnabled,
  SKU_FIELDS,
  testProducts,
  type CpFeed,
  type CpLocale,
  type CpMethod,
  type CpRun,
  type CustomPlatform,
  type FieldMapping,
} from "@/lib/api/customPlatform";

const input =
  "h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm disabled:cursor-not-allowed disabled:opacity-60";
const card = "rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4";
const label = "mb-1 block text-xs font-medium text-[var(--text-body)]";

const when = (iso: string | null): string => (iso ? new Date(iso).toLocaleString() : "—");
const bytes = (n: number): string =>
  n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`;

const LOCALES: Array<[CpLocale, string]> = [
  ["en", "English"],
  ["ar", "Arabic"],
  ["ru", "Russian"],
];

const FIELD_LABEL: Record<string, string> = {
  title: "Title",
  description: "Description",
  properties: "Properties",
  images: "Images links",
  skus: "SKUs",
  sku: "SKU",
  price: "Price (trader price)",
  stock: "Stock (virtual)",
  country: "Country",
};

// ── client-side mirror of the server mapping, for the live body preview ─────

interface Sku { sku: string; price: number | null; stock: number; country: string }
interface Product {
  title: string;
  description: string;
  properties: Record<string, string>;
  images: string[];
  skus: Sku[];
}

function setPath(o: Record<string, unknown>, path: string, v: unknown): void {
  const parts = path.split(".");
  let cur = o;
  for (let i = 0; i < parts.length - 1; i++) {
    const n = cur[parts[i]];
    if (typeof n !== "object" || n === null || Array.isArray(n)) cur[parts[i]] = {};
    cur = cur[parts[i]] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = v;
}

function previewBody(p: Product, m: FieldMapping): unknown {
  const out: Record<string, unknown> = {};
  for (const f of PRODUCT_FIELDS) {
    const k = m.product[f].trim();
    if (!k) continue;
    if (f === "skus") {
      setPath(
        out,
        k,
        p.skus.map((s) => {
          const o: Record<string, unknown> = {};
          for (const sf of SKU_FIELDS) if (m.sku[sf].trim()) setPath(o, m.sku[sf].trim(), s[sf]);
          return o;
        }),
      );
    } else setPath(out, k, p[f]);
  }
  if (!m.wrapper.trim()) return [out];
  const w: Record<string, unknown> = {};
  setPath(w, m.wrapper.trim(), [out]);
  return w;
}

// ── page ─────────────────────────────────────────────────────────────────────

export default function CustomPlatformPage() {
  const [platforms, setPlatforms] = React.useState<CustomPlatform[] | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<number | null>(null);
  const [editing, setEditing] = React.useState<CustomPlatform | "new" | null>(null);

  const load = React.useCallback(() => {
    fetchCustomPlatforms()
      .then(setPlatforms)
      .catch((e) => setErr(friendlyMessage(e).message));
  }, []);
  React.useEffect(load, [load]);

  const current = platforms?.find((p) => p.id === selected) ?? null;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Custom Platform</h1>
        {current && (
          <>
            <span className="text-[var(--text-body)]">/</span>
            <span className="font-medium">{current.name}</span>
            <div className="ms-auto flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setEditing(current)}>
                Edit platform
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(null)}>
                All platforms
              </Button>
            </div>
          </>
        )}
      </div>

      {err && <p className="mb-3 text-sm text-danger">{err}</p>}

      {editing && (
        <PlatformForm
          platform={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(p) => {
            setEditing(null);
            load();
            setSelected(p.id);
          }}
          onDeleted={() => {
            setEditing(null);
            setSelected(null);
            load();
          }}
        />
      )}

      {!current && !editing && (
        <PlatformPicker platforms={platforms} onPick={setSelected} onAdd={() => setEditing("new")} />
      )}

      {current && !editing && <PlatformWorkspace key={current.id} platform={current} />}
    </div>
  );
}

function PlatformPicker({
  platforms,
  onPick,
  onAdd,
}: {
  platforms: CustomPlatform[] | null;
  onPick: (id: number) => void;
  onAdd: () => void;
}) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm text-[var(--text-body)]">Pick a platform to manage, or add a new one.</p>
        <Button size="sm" onClick={onAdd}>
          Add platform
        </Button>
      </div>
      {platforms === null ? (
        <p className="text-sm text-[var(--text-body)]">Loading…</p>
      ) : platforms.length === 0 ? (
        <div className={`${card} text-center text-sm text-[var(--text-body)]`}>No platforms yet.</div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {platforms.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onPick(p.id)}
              className={`${card} text-start transition hover:border-primary-300`}
            >
              <div className="font-medium">{p.name}</div>
              <div className="mt-1 truncate text-xs text-[var(--text-body)]">{p.baseUrl}</div>
              <div className="mt-2 text-xs text-[var(--text-body)]">
                {p.headers.length} credential header{p.headers.length === 1 ? "" : "s"} ·{" "}
                {LOCALES.find(([k]) => k === p.locale)?.[1]}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PlatformForm({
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

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    try {
      const p = await saveCustomPlatform({
        id: platform?.id,
        name,
        baseUrl,
        locale,
        headers: headers.filter((h) => h.key.trim()).map(({ key, value }) => ({ key, value })),
      });
      notify.success("Platform saved");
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
      notify.success("Platform deleted");
      onDeleted();
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    }
  };

  return (
    <form onSubmit={submit} className={`${card} mb-4 space-y-4`}>
      <h2 className="font-semibold">{platform ? "Edit platform" : "Add platform"}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="cp-name">
            Platform name <span className="text-danger">*</span>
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
            Delete platform
          </Button>
        )}
      </div>
    </form>
  );
}

type Tab = "products" | "orders";

function PlatformWorkspace({ platform }: { platform: CustomPlatform }) {
  const [tab, setTab] = React.useState<Tab>("products");
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        <Button size="sm" variant={tab === "products" ? "primary" : "outline"} onClick={() => setTab("products")}>
          Products
        </Button>
        <Button size="sm" variant="outline" disabled title="Coming soon">
          Orders · Coming soon
        </Button>
      </div>
      {tab === "products" && <ProductsTab platform={platform} />}
    </div>
  );
}

function ProductsTab({ platform }: { platform: CustomPlatform }) {
  const [feed, setFeed] = React.useState<CpFeed | null>(null);
  const [product, setProduct] = React.useState<Product | null | undefined>(undefined);
  const [runs, setRuns] = React.useState<CpRun[]>([]);
  const [method, setMethod] = React.useState<CpMethod>("POST");
  const [path, setPath] = React.useState("");
  const [mapping, setMapping] = React.useState<FieldMapping | null>(null);
  const [busy, setBusy] = React.useState<"save" | "test" | "toggle" | null>(null);
  const [lastTest, setLastTest] = React.useState<CpRun | null>(null);
  const [loadErr, setLoadErr] = React.useState<string | null>(null);

  const adopt = (f: CpFeed): void => {
    setFeed(f);
    setMethod(f.method);
    setPath(f.path);
    setMapping(f.mapping);
  };

  React.useEffect(() => {
    let live = true;
    Promise.all([fetchProductsFeed(platform.id), fetchProductsPreview(platform.id), fetchProductsRuns(platform.id)])
      .then(([f, p, r]) => {
        if (!live) return;
        adopt(f);
        setProduct((p.product as Product | null) ?? null);
        setRuns(r);
      })
      .catch((e) => live && setLoadErr(friendlyMessage(e).message));
    return () => {
      live = false;
    };
  }, [platform.id]);

  if (loadErr) return <p className="text-sm text-danger">{loadErr}</p>;
  if (!feed || !mapping || product === undefined) return <p className="text-sm text-[var(--text-body)]">Loading…</p>;

  const dirty =
    method !== feed.method || path !== feed.path || JSON.stringify(mapping) !== JSON.stringify(feed.mapping);

  const save = async (): Promise<CpFeed | null> => {
    setBusy("save");
    try {
      const f = await saveProductsFeed(platform.id, method, path, mapping);
      adopt(f);
      return f;
    } catch (e) {
      notify.error(friendlyMessage(e).message);
      return null;
    } finally {
      setBusy(null);
    }
  };

  const test = async (): Promise<void> => {
    if (dirty && !(await save())) return;
    setBusy("test");
    try {
      const r = await testProducts(platform.id);
      adopt(r.feed);
      setLastTest(r.run);
      setRuns((x) => [r.run, ...x].slice(0, 30));
      if (r.run.ok) notify.success(`Test passed (HTTP ${r.run.httpStatus}). You can enable the daily push now.`);
      else notify.error(`Test failed: ${r.run.error ?? `HTTP ${r.run.httpStatus}`}`);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(null);
    }
  };

  const toggle = async (): Promise<void> => {
    setBusy("toggle");
    try {
      adopt(await setProductsEnabled(platform.id, !feed.enabled));
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(null);
    }
  };

  const setProd = (f: (typeof PRODUCT_FIELDS)[number], v: string): void =>
    setMapping({ ...mapping, product: { ...mapping.product, [f]: v } });
  const setSku = (f: (typeof SKU_FIELDS)[number], v: string): void =>
    setMapping({ ...mapping, sku: { ...mapping.sku, [f]: v } });

  const canEnable = feed.tested && !dirty;

  return (
    <div className="space-y-4">
      {/* Request line + status */}
      <div className={card}>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-28">
            <label className={label} htmlFor="cp-method">
              Method
            </label>
            <select id="cp-method" className={input} value={method} onChange={(e) => setMethod(e.target.value as CpMethod)}>
              {(["POST", "PUT", "PATCH"] as CpMethod[]).map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </div>
          <div className="min-w-0 flex-1">
            <label className={label} htmlFor="cp-path">
              Endpoint
            </label>
            <div className="flex items-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]">
              <span className="max-w-[45%] truncate ps-3 text-sm text-[var(--text-body)]" dir="ltr">
                {platform.baseUrl}/
              </span>
              <input
                id="cp-path"
                className="h-10 min-w-0 flex-1 bg-transparent px-1 text-sm outline-none"
                dir="ltr"
                placeholder="v1/products"
                value={path}
                onChange={(e) => setPath(e.target.value.replace(/^\/+/, ""))}
              />
            </div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`rounded-full px-3 py-1 font-medium ${
              feed.enabled ? "bg-success/15 text-success" : "bg-[var(--surface-muted)] text-[var(--text-body)]"
            }`}
          >
            {feed.enabled ? "Daily push ON · 06:00 Cairo" : "Daily push OFF"}
          </span>
          <span className={feed.tested && !dirty ? "text-success" : "text-[var(--text-body)]"}>
            {dirty ? "Unsaved changes" : feed.tested ? `Tested ${when(feed.testedAt)}` : "Not tested with these settings"}
          </span>
          {feed.lastRunAt && (
            <span className="text-[var(--text-body)]">
              · Last run {when(feed.lastRunAt)} {feed.lastRunOk ? "✓" : "✗"}
            </span>
          )}
        </div>
      </div>

      {/* Split: our product | their keys */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={card}>
          <h2 className="mb-3 font-semibold">Our product (first drop-shipping product)</h2>
          {product ? <ProductView p={product} /> : <p className="text-sm text-[var(--text-body)]">No drop-shipping product found.</p>}
        </div>

        <div className={card}>
          <h2 className="mb-1 font-semibold">Their keys</h2>
          <p className="mb-3 text-xs text-[var(--text-body)]">
            The key name each field is sent under. Leave empty to not send it. Use dots to nest (pricing.amount).
          </p>
          <KeyRow label="Products list key" hint="empty = body is the array" value={mapping.wrapper} onChange={(v) => setMapping({ ...mapping, wrapper: v })} />
          <div className="my-3 border-t border-[var(--border)]" />
          {PRODUCT_FIELDS.map((f) => (
            <KeyRow key={f} label={FIELD_LABEL[f]} value={mapping.product[f]} onChange={(v) => setProd(f, v)} />
          ))}
          <div className="mt-3 rounded-[var(--radius-md)] bg-[var(--surface-muted)] p-3">
            <div className="mb-2 text-xs font-medium">Inside each SKU</div>
            {SKU_FIELDS.map((f) => (
              <KeyRow key={f} label={FIELD_LABEL[f]} value={mapping.sku[f]} onChange={(v) => setSku(f, v)} />
            ))}
          </div>
        </div>
      </div>

      {/* Body preview + actions */}
      <div className={card}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">Request body (test = this one product; daily push = all products in one request)</h2>
        </div>
        <pre className="max-h-80 overflow-auto rounded-[var(--radius-md)] bg-[var(--surface-muted)] p-3 text-xs" dir="ltr">
          {product ? JSON.stringify(previewBody(product, mapping), null, 2) : "—"}
        </pre>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={!dirty} loading={busy === "save"} onClick={() => void save()}>
            Save
          </Button>
          <Button size="sm" variant="accent" disabled={!product || busy !== null} loading={busy === "test"} onClick={() => void test()}>
            {dirty ? "Save & send test request" : "Send test request"}
          </Button>
          <Button
            size="sm"
            variant={feed.enabled ? "danger" : "success"}
            disabled={(!feed.enabled && !canEnable) || busy !== null}
            loading={busy === "toggle"}
            title={!feed.enabled && !canEnable ? "A successful test with the current settings is required" : undefined}
            onClick={() => void toggle()}
          >
            {feed.enabled ? "Disable daily push" : "Enable daily push"}
          </Button>
        </div>
        {lastTest && (
          <div className={`mt-3 rounded-[var(--radius-md)] p-3 text-xs ${lastTest.ok ? "bg-success/10" : "bg-danger/10"}`}>
            <div className="font-medium">
              {lastTest.ok ? "Success" : "Failed"} · HTTP {lastTest.httpStatus ?? "—"} · {lastTest.durationMs} ms
              {lastTest.error ? ` · ${lastTest.error}` : ""}
            </div>
            {lastTest.responseExcerpt && (
              <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap" dir="ltr">
                {lastTest.responseExcerpt}
              </pre>
            )}
          </div>
        )}
      </div>

      <RunsLog runs={runs} />
    </div>
  );
}

function KeyRow({ label: l, hint, value, onChange }: { label: string; hint?: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="mb-2 grid grid-cols-[9rem_1fr] items-center gap-2">
      <span className="text-sm">
        {l}
        {hint && <span className="block text-[10px] text-[var(--text-body)]">{hint}</span>}
      </span>
      <input className={input} dir="ltr" value={value} placeholder="not sent" onChange={(e) => onChange(e.target.value.trim())} />
    </div>
  );
}

function ProductView({ p }: { p: Product }) {
  const props = Object.entries(p.properties);
  return (
    <div className="space-y-3 text-sm">
      <Field name="Title">{p.title || "—"}</Field>
      <Field name="Description">
        <p className="max-h-32 overflow-auto whitespace-pre-wrap text-[var(--text-body)]">{p.description || "—"}</p>
      </Field>
      <Field name="Properties">
        {props.length === 0 ? (
          "—"
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            {props.map(([k, v]) => (
              <React.Fragment key={k}>
                <dt className="text-[var(--text-body)]">{k}</dt>
                <dd>{v}</dd>
              </React.Fragment>
            ))}
          </dl>
        )}
      </Field>
      <Field name="Images links">
        {p.images.length === 0 ? (
          "—"
        ) : (
          <div className="flex flex-wrap gap-2">
            {p.images.map((u) => (
              <a key={u} href={u} target="_blank" rel="noreferrer noopener" title={u}>
                {/* eslint-disable-next-line @next/next/no-img-element -- external/admin preview thumbnails */}
                <img src={u} alt="" loading="lazy" className="h-14 w-14 rounded border border-[var(--border)] object-cover" />
              </a>
            ))}
          </div>
        )}
      </Field>
      <Field name={`SKUs (${p.skus.length})`}>
        <div className="max-h-56 overflow-auto">
          <table className="w-full text-xs">
            <thead className="text-[var(--text-body)]">
              <tr>
                <th className="py-1 text-start">SKU</th>
                <th className="text-end">Price</th>
                <th className="text-end">Stock</th>
                <th className="text-end">Country</th>
              </tr>
            </thead>
            <tbody>
              {p.skus.map((s) => (
                <tr key={`${s.country}-${s.sku}`} className="border-t border-[var(--border)]">
                  <td className="py-1" dir="ltr">{s.sku}</td>
                  <td className="text-end">{s.price ?? "—"}</td>
                  <td className="text-end">{s.stock}</td>
                  <td className="text-end">{s.country}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Field>
    </div>
  );
}

function Field({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-0.5 text-xs font-medium text-[var(--text-body)]">{name}</div>
      <div>{children}</div>
    </div>
  );
}

function RunsLog({ runs }: { runs: CpRun[] }) {
  return (
    <div className={card}>
      <h2 className="mb-3 font-semibold">Push log</h2>
      {runs.length === 0 ? (
        <p className="text-sm text-[var(--text-body)]">No requests sent yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-[var(--text-body)]">
              <tr className="text-start">
                <th className="py-1 text-start">When</th>
                <th className="text-start">Type</th>
                <th className="text-start">Result</th>
                <th className="text-end">Products</th>
                <th className="text-end">SKUs</th>
                <th className="text-end">Size</th>
                <th className="text-end">Tries</th>
                <th className="text-start ps-3">Error</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id} className="border-t border-[var(--border)] align-top">
                  <td className="py-1 whitespace-nowrap">{when(r.createdAt)}</td>
                  <td>{r.trigger === "cron" ? "Daily push" : "Test"}</td>
                  <td className={r.ok ? "text-success" : "text-danger"}>
                    {r.ok ? "OK" : "Failed"} {r.httpStatus ? `· ${r.httpStatus}` : ""}
                  </td>
                  <td className="text-end">{r.productCount}</td>
                  <td className="text-end">{r.skuCount}</td>
                  <td className="text-end whitespace-nowrap">{bytes(r.payloadBytes)}</td>
                  <td className="text-end">{r.attempts}</td>
                  <td className="ps-3 text-danger">{r.error ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
