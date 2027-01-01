"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { downloadUrl } from "@/lib/api-url";
import { authStore } from "@/lib/auth-store";
import { friendlyMessage } from "@/lib/useResource";
import {
  PRODUCT_FIELDS,
  SKU_FIELDS,
  type CpFeed,
  type CpFilterOptions,
  type CpFilters,
  type CpMethod,
  type CpRun,
  type CustomPlatform,
  type FieldMapping,
} from "@/lib/api/customPlatform";
import { cpApi } from "@/lib/api/cpApi";
import { useCooldown } from "@/components/api-manager/TestButton";
import { FeedFilters } from "./FeedFilters";
import { bytes, card, input, label, when } from "./shared";

const FIELD_LABEL: Record<string, string> = {
  id: "Product ID",
  title: "Title",
  description: "Description",
  properties: "Properties",
  images: "Images links",
  skus: "SKUs",
  sku: "SKU",
  price: "Price",
  stock: "Stock",
  country: "Country",
  currency: "Currency",
  variants: "Variants",
  countries: "Countries",
};

// ── client-side mirror of the server mapping, for the live body preview ─────

interface Sku {
  sku: string;
  price: number | null;
  stock: number;
  country: string;
  currency: string;
  variants: Record<string, string>;
}
export interface Product {
  id: string;
  price: number | null;
  stock: number;
  title: string;
  description: string;
  properties: Record<string, string>;
  images: string[];
  skus: Sku[];
  countries: string[];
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
  const payload = [out];
  if (!m.wrapper.trim()) return payload;
  const w: Record<string, unknown> = {};
  setPath(w, m.wrapper.trim(), payload);
  return w;
}

export function ProductsPanel({ platform, staff = true }: { platform: CustomPlatform; staff?: boolean }) {
  const api = React.useMemo(() => cpApi(staff), [staff]);
  const cool = useCooldown(!staff);
  const [feed, setFeed] = React.useState<CpFeed | null>(null);
  const [filters, setFilters] = React.useState<CpFilters | null>(null);
  const [options, setOptions] = React.useState<CpFilterOptions>({ countries: [], categories: [] });
  const [preview, setPreview] = React.useState<{ key: string; samples: Product[]; total: number } | null>(null);
  const [runs, setRuns] = React.useState<CpRun[]>([]);
  const [method, setMethod] = React.useState<CpMethod>("POST");
  const [path, setPath] = React.useState("");
  const [mapping, setMapping] = React.useState<FieldMapping | null>(null);
  const [busy, setBusy] = React.useState<"save" | "test" | "toggle" | null>(null);
  const [lastTest, setLastTest] = React.useState<CpRun | null>(null);
  const [pushing, setPushing] = React.useState(false);
  const [loadErr, setLoadErr] = React.useState<string | null>(null);

  const adopt = (f: CpFeed): void => {
    setFeed(f);
    setMethod(f.method);
    setPath(f.path);
    setMapping(f.mapping);
    setFilters(f.filters);
  };

  React.useEffect(() => {
    let live = true;
    Promise.all([api.fetchProductsFeed(platform.id), api.fetchFilterOptions(), api.fetchProductsRuns(platform.id)])
      .then(([f, o, r]) => {
        if (!live) return;
        adopt(f);
        setOptions(o);
        setRuns(r);
      })
      .catch((e) => live && setLoadErr(friendlyMessage(e).message));
    return () => {
      live = false;
    };
  }, [platform.id, api]);

  // What the filters send, saved or not. Keyed on their content: a save returns an equal copy.
  const filterKey = filters && JSON.stringify(filters);
  React.useEffect(() => {
    if (!filterKey) return;
    let live = true;
    api
      .fetchProductsPreview(platform.id, JSON.parse(filterKey) as CpFilters)
      .then((p) => live && setPreview({ key: filterKey, samples: p.samples as Product[], total: p.total }))
      .catch((e) => {
        if (!live) return;
        notify.error(friendlyMessage(e).message);
        setPreview({ key: filterKey, samples: [], total: 0 });
      });
    return () => {
      live = false;
    };
  }, [platform.id, api, filterKey]);

  // While a manual push runs, refresh the run log every 3s until the server says it is done.
  React.useEffect(() => {
    if (!pushing) return;
    const t = setInterval(() => {
      void Promise.all([api.fetchProductsPushing(platform.id), api.fetchProductsRuns(platform.id), api.fetchProductsFeed(platform.id)])
        .then(([on, r, f]) => {
          setRuns(r);
          setFeed(f);
          if (!on) {
            setPushing(false);
            notify.success("Push finished — see the run log below.");
          }
        })
        .catch(() => undefined);
    }, 3000);
    return () => clearInterval(t);
  }, [pushing, platform.id, api]);

  if (loadErr) return <p className="text-sm text-danger">{loadErr}</p>;
  if (!feed || !mapping || !filters) return <p className="text-sm text-[var(--text-body)]">Loading…</p>;

  const product = preview?.samples[0] ?? null;
  const previewing = preview?.key !== filterKey;
  const dirty =
    method !== feed.method ||
    path !== feed.path ||
    JSON.stringify(mapping) !== JSON.stringify(feed.mapping) ||
    filterKey !== JSON.stringify(feed.filters);

  const save = async (): Promise<CpFeed | null> => {
    setBusy("save");
    try {
      const f = await api.saveProductsFeed(platform.id, method, path, mapping, filters);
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
      cool.start();
      const r = await api.testProducts(platform.id);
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

  const pushNow = async (): Promise<void> => {
    if (dirty && !(await save())) return;
    try {
      await api.pushProductsNow(platform.id);
      setPushing(true);
      notify.success("Push started — new and changed products are sent 50 per request.");
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    }
  };

  const toggle = async (): Promise<void> => {
    setBusy("toggle");
    try {
      adopt(await api.setProductsEnabled(platform.id, !feed.enabled));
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
            {feed.enabled ? "Daily push ON · 06:00 Cairo · changes only" : "Daily push OFF"}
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

      <FeedFilters value={filters} onChange={setFilters} options={options} preview={preview} loading={previewing} />

      {/* Split: our product | their keys */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={card}>
          <h2 className="mb-3 font-semibold">Our product (first one)</h2>
          {product ? <ProductView p={product} /> : <p className="text-sm text-[var(--text-body)]">{previewing ? "Loading…" : "No product matches the filters."}</p>}
        </div>

        <div className={card}>
          <h2 className="mb-1 font-semibold">Their keys</h2>
          <p className="mb-3 text-xs text-[var(--text-body)]">
            The key name each field is sent under. Leave empty to not send it. Use dots to nest (pricing.amount).
          </p>
          <KeyRow label="Products list key" value={mapping.wrapper} onChange={(v) => setMapping({ ...mapping, wrapper: v })} />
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
          <h2 className="font-semibold">Request body</h2>
          <span className="text-xs text-[var(--text-body)]">test = this one product · daily push / Push now = only the products that changed since the last push, 50 per request (everything on the first run or after the filters change)</span>
        </div>
        <pre className="max-h-80 overflow-auto rounded-[var(--radius-md)] bg-[var(--surface-muted)] p-3 text-xs" dir="ltr">
          {product ? JSON.stringify(previewBody(product, mapping), null, 2) : "—"}
        </pre>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={!dirty} loading={busy === "save"} onClick={() => void save()}>
            Save
          </Button>
          <Button size="sm" variant="accent" disabled={!product || busy !== null || cool.left > 0} loading={busy === "test"} onClick={() => void test()}>
            {(dirty ? "Save & send test request" : "Send test request") + (cool.left > 0 ? ` (${cool.left}s)` : "")}
          </Button>
          {staff && (
            <>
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
          <Button
            size="sm"
            variant="primary"
            disabled={!feed.tested || dirty || pushing || busy !== null}
            loading={pushing}
            title={!feed.tested ? "A successful test with the current settings is required" : undefined}
            onClick={() => void pushNow()}
          >
            Push now (new &amp; changed)
          </Button>
            </>
          )}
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
      <Field name="Product ID">{p.id}</Field>
      <Field name="Title">{p.title || "—"}</Field>
      <Field name="Price / Stock (product level)">
        {p.price ?? "—"} / {p.stock}
      </Field>
      <Field name="Countries">{(p.countries ?? []).join(", ") || "—"}</Field>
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
                <th className="text-start">Variants</th>
                <th className="text-end">Price</th>
                <th className="text-end">Stock</th>
                <th className="text-end">Country</th>
              </tr>
            </thead>
            <tbody>
              {p.skus.map((s, i) => (
                <tr key={i} className="border-t border-[var(--border)]">
                  <td className="py-1" dir="ltr">{s.sku}</td>
                  <td>
                    {Object.keys(s.variants ?? {}).length === 0
                      ? "—"
                      : Object.entries(s.variants).map(([k, v]) => `${k}: ${v}`).join(", ")}
                  </td>
                  <td className="text-end">
                    {s.price ?? "—"} {s.currency}
                  </td>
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

/**
 * The payload endpoint is an authenticated GET, so a plain <a href> would reach it
 * without the bearer token and fail with 401. Fetch with the token, then hand the
 * blob to a synthetic link (same pattern as the table export download).
 */
async function downloadPayload(runId: number): Promise<void> {
  try {
    const res = await fetch(downloadUrl(`/custom-platform/runs/${runId}/payload`), {
      headers: { Authorization: `Bearer ${authStore.access ?? ""}` },
    });
    if (!res.ok) throw new Error(res.status === 404 ? "No payload was kept for this run." : `Download failed (${res.status}).`);
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = `payload-run${runId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    notify.error(friendlyMessage(e).message);
  }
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
                <th className="text-end">Payload</th>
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
                  <td className="text-end">
                    {r.hasPayload ? (
                      <button
                        type="button"
                        onClick={() => void downloadPayload(r.id)}
                        className="text-[var(--primary)] underline"
                      >
                        Download
                      </button>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
