"use client";

import * as React from "react";
import { MappingEditor } from "@/components/integrations/MappingEditor";
import { buildCurl, type MappingValue } from "@/components/integrations/sampleRequest";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { Pill } from "@/components/table/cells";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Modal";
import { card, input, label } from "@/components/custom-platform/shared";
import { notify } from "@/lib/notify";
import { generateAndCopy } from "@/lib/generateAndCopy";
import { friendlyMessage } from "@/lib/useResource";
import {
  disableIntegration,
  enableIntegration,
  fetchIntegration,
  fetchIntegrations,
  rotateIntegrationSecret,
  rotateIntegrationSigningSecret,
  saveIntegration,
  type IntegrationDetail,
  type IntegrationRow,
} from "@/lib/api/integrations";
import { sendTestOrder, type TestOrderResult } from "@/lib/api/apiManager";
import { useCooldown } from "./TestButton";

const sh = (s: string): string => s.replace(/'/g, "'\\''");

/** Sample values for the live test form, keyed by our canonical field key (reference is prefixed TEST-). */
const SAMPLE: Record<string, string> = {
  Reference: `TEST-${Date.now().toString(36).toUpperCase()}`,
  Name: "Test Customer",
  Phone: "0501234567",
  City: "Riyadh",
  Address: "12 Example Street",
  "National Address": "RRRD2929",
  Note: "Call before arriving.",
  "COD Amount": "250",
  Store: "https://example.com",
  "Product Description": "Sample item",
  Area: "Olaya",
  "Payment Type": "cod",
  Weight: "1",
  Date: new Date().toISOString(),
  Pieces: "1",
  Price: "100",
};

type Form = { top: Record<string, string>; line: Record<string, string> };

const formFrom = (m: MappingValue, sku: string | null): Form => {
  const top: Record<string, string> = {};
  for (const l of [...m.fields, ...m.extras]) {
    const p = l.parameter.trim();
    if (p) top[p] = SAMPLE[l.key] ?? "sample";
  }
  const line: Record<string, string> = {};
  for (const l of m.products) {
    const p = l.parameter.trim();
    if (p) line[p] = l.key === "SKU" ? (sku ?? "") : (SAMPLE[l.key] ?? "sample");
  }
  return { top, line };
};

const NUMERIC = new Set(["COD Amount", "Weight", "Pieces", "Price"]);

const ClipboardIcon = (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <rect x="6" y="4" width="8" height="3" rx="1" stroke="currentColor" strokeWidth="1.5" />
    <path
      d="M6 5.5H5a1.5 1.5 0 0 0-1.5 1.5v9A1.5 1.5 0 0 0 5 17.5h10a1.5 1.5 0 0 0 1.5-1.5V7A1.5 1.5 0 0 0 15 5.5h-1"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  </svg>
);

/** Same look as the integration wizard's credential fields, but WRITABLE, with Regenerate inside. */
function CredField({
  title,
  value,
  onChange,
  placeholder,
  busy,
  onRegenerate,
  regenLabel,
}: {
  title: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  busy: boolean;
  onRegenerate: () => void;
  regenLabel: string;
}) {
  const copy = async (): Promise<void> => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      notify.success("Copied");
    } catch {
      notify.error("Could not copy — select the text and copy it manually.");
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">{title}</span>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={title}
        autoComplete="off"
        dir="ltr"
        className="pr-[10.5rem]"
        rightSlot={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRegenerate}
              disabled={busy}
              className="flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs font-semibold text-[var(--text-body)] transition hover:border-primary-500 hover:text-primary-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy && <Spinner />}
              {regenLabel}
            </button>
            <button
              type="button"
              title="Copy"
              aria-label="Copy"
              onClick={() => void copy()}
              disabled={!value}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-[var(--border)] text-[var(--text-body)] transition hover:border-primary-500 hover:text-primary-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {ClipboardIcon}
            </button>
          </div>
        }
      />
    </div>
  );
}

/**
 * Insert Order. Row of the merchant's CUSTOM integrations (+ Add Integration), then two columns:
 * left = info (name/URL editable), credentials, test-order form, live cURL, Send test order;
 * right = payload schema editor. Same for merchant and staff; `staff` only adds enable/disable.
 * The token / signing secret are typed in (never stored readable); Regenerate fills them.
 */
export function InsertOrderPanel({ merchantId, staff }: { merchantId: string | null; staff: boolean }) {
  const router = useAppRouter();
  const cool = useCooldown(!staff);
  const [rows, setRows] = React.useState<IntegrationRow[] | null>(null);
  const [sel, setSel] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<IntegrationDetail | null>(null);
  const [mapping, setMapping] = React.useState<MappingValue | null>(null);
  const [token, setToken] = React.useState("");
  const [secret, setSecret] = React.useState("");
  const [form, setForm] = React.useState<Form>({ top: {}, line: {} });
  const [result, setResult] = React.useState<TestOrderResult | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);
  const [editing, setEditing] = React.useState(false);
  const [eName, setEName] = React.useState("");
  const [eUrl, setEUrl] = React.useState("");

  React.useEffect(() => {
    let live = true;
    const q = new URLSearchParams({ type: "custom", perPage: "50" });
    if (staff && merchantId) q.set("userId", merchantId);
    fetchIntegrations(q)
      .then((p) => {
        if (!live) return;
        setRows(p.rows);
        setSel((cur) => cur ?? p.rows[0]?.id ?? null);
      })
      .catch((e) => live && setErr(friendlyMessage(e).message));
    return () => {
      live = false;
    };
  }, [merchantId, staff, tick]);

  React.useEffect(() => {
    if (!sel) return;
    let live = true;
    fetchIntegration(sel)
      .then((d) => {
        if (!live) return;
        setDetail(d);
        const m = d.mapping ?? null;
        setMapping(m);
        if (m) setForm(formFrom(m, d.products[0]?.code ?? null));
      })
      .catch((e) => live && setErr(friendlyMessage(e).message));
    return () => {
      live = false;
    };
  }, [sel, tick]);

  // Switching integration clears typed credentials and the last result (a token belongs to ONE integration).
  const select = (id: string): void => {
    if (id === sel) return;
    setDetail(null);
    setToken("");
    setSecret("");
    setResult(null);
    setEditing(false);
    setSel(id);
  };

  const row = detail?.integration ?? null;
  const signed = Boolean(row?.target.hasSigningSecret) || secret.trim() !== "";
  const endpoint = row?.webhookPath ?? null;

  const onMapping = React.useCallback(
    (m: MappingValue) => {
      setMapping(m);
      setForm((f) => {
        const next = formFrom(m, detail?.products[0]?.code ?? null);
        for (const k of Object.keys(next.top)) if (f.top[k] !== undefined) next.top[k] = f.top[k];
        for (const k of Object.keys(next.line)) if (f.line[k] !== undefined) next.line[k] = f.line[k];
        return next;
      });
    },
    [detail],
  );

  const body = React.useMemo(() => {
    const out: Record<string, unknown> = {};
    const numKeys = new Set((mapping?.fields ?? []).filter((l) => NUMERIC.has(l.key)).map((l) => l.parameter.trim()));
    for (const [k, v] of Object.entries(form.top)) out[k] = numKeys.has(k) && v !== "" && !Number.isNaN(Number(v)) ? Number(v) : v;
    if (Object.keys(form.line).length) {
      const lineNum = new Set((mapping?.products ?? []).filter((l) => NUMERIC.has(l.key)).map((l) => l.parameter.trim()));
      const line: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(form.line)) line[k] = lineNum.has(k) && v !== "" && !Number.isNaN(Number(v)) ? Number(v) : v;
      out.products = [line];
    }
    return out;
  }, [form, mapping]);

  const curl = React.useMemo(() => {
    if (!mapping) return "";
    let c = buildCurl(mapping, { endpoint, signed, sampleSku: null });
    c = c.replace(/^BODY='[\s\S]*?'\n(?=TS=|curl)/m, `BODY='${sh(JSON.stringify(body))}'\n`);
    if (token.trim()) c = c.replace("TOKEN='YOUR_TOKEN'", `TOKEN='${sh(token.trim())}'`);
    if (secret.trim()) c = c.replace("SECRET='YOUR_SIGNING_SECRET'", `SECRET='${sh(secret.trim())}'`);
    return c;
  }, [mapping, endpoint, signed, body, token, secret]);

  const copy = async (text: string, ok: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      notify.success(ok);
    } catch {
      notify.error("Could not copy — select the text and copy it manually.");
    }
  };

  const regenToken = async (): Promise<void> => {
    if (!sel || !window.confirm("Generate a new token? The old webhook URL stops working immediately.")) return;
    setBusy("token");
    try {
      const tokenOf = (url: string | null | undefined): string => (url ? (new URL(url).searchParams.get("t") ?? "") : "");
      const r = await generateAndCopy(rotateIntegrationSecret(sel), (x) => tokenOf(x.webhookUrl));
      setToken(tokenOf(r.webhookUrl));
      notify.success("New token generated and filled in. It is shown only now — store it.");
      setTick((n) => n + 1);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(null);
    }
  };

  const regenSecret = async (): Promise<void> => {
    if (!sel || !window.confirm("Generate a new signing secret? Your sender must switch to it immediately.")) return;
    setBusy("secret");
    try {
      setSecret((await generateAndCopy(rotateIntegrationSigningSecret(sel), (x) => x.signingSecret)).signingSecret);
      notify.success("New signing secret generated and filled in. It is shown only now — store it.");
      setTick((n) => n + 1);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(null);
    }
  };

  /** Saves the integration with the current mapping and (optionally) a new store name / URL. */
  const persist = async (what: "payload" | "info"): Promise<void> => {
    if (!row || !mapping) return;
    setBusy(what);
    try {
      await saveIntegration({
        id: row.id,
        label: row.label ?? undefined,
        type: row.type,
        market: row.market,
        countryId: row.countryId,
        feeProfileId: row.feeProfileId,
        userId: staff ? row.userId : undefined,
        storeName: (what === "info" ? eName.trim() : row.target.storeName) || undefined,
        storefrontUrl: (what === "info" ? eUrl.trim() : row.target.storefrontUrl) || undefined,
        mapping: {
          fields: mapping.fields.map((l) => ({ key: l.key, parameter: l.parameter })),
          products: mapping.products.map((l) => ({ key: l.key, parameter: l.parameter })),
          extras: mapping.extras.map((l) => ({ key: l.key, parameter: l.parameter })),
        },
        skuIds: detail?.products.map((p) => p.skuId),
      });
      notify.success(what === "info" ? "Integration saved" : "Payload saved");
      if (what === "info") setEditing(false);
      setTick((n) => n + 1);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(null);
    }
  };

  const toggleBlock = async (): Promise<void> => {
    if (!row) return;
    setBusy("block");
    try {
      if (row.blockedAt) await enableIntegration(row.id);
      else await disableIntegration(row.id);
      setTick((n) => n + 1);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(null);
    }
  };

  const send = async (): Promise<void> => {
    if (!sel) return;
    if (!token.trim()) {
      notify.error("Paste the token first (or regenerate it).");
      return;
    }
    if (row?.target.hasSigningSecret && !secret.trim()) {
      notify.error("This integration requires signing — paste the signing secret (or regenerate it).");
      return;
    }
    setBusy("send");
    setResult(null);
    cool.start();
    try {
      const r = await sendTestOrder({
        integrationId: sel,
        token: token.trim(),
        signingSecret: secret.trim() || undefined,
        bodyJson: JSON.stringify(body),
      });
      setResult(r);
      if (r.ok) notify.success("Test order accepted.");
      else notify.error(`Test order failed: ${r.error ?? "unknown error"}`);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(null);
    }
  };

  if (err) return <p className="text-sm text-danger">{err}</p>;
  if (!rows) return <p className="text-sm text-[var(--text-body)]">Loading…</p>;

  return (
    <div className="space-y-4">
      {/* Full row: every Custom integration + Add Integration at the end */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap gap-2" role="tablist" aria-label="Custom integrations">
          {rows.map((r) => (
            <button
              key={r.id}
              type="button"
              role="tab"
              aria-selected={sel === r.id}
              onClick={() => select(r.id)}
              className={`rounded-full border px-3 py-1 text-sm ${
                sel === r.id ? "border-primary-500 bg-primary-500/10 font-medium" : "border-[var(--border)] text-[var(--text-body)]"
              }`}
            >
              {r.target.storeName || r.label || `#${r.id}`}
            </button>
          ))}
          {rows.length === 0 && <span className="py-1 text-sm text-[var(--text-body)]">No Custom integration yet.</span>}
        </div>
        <Button size="sm" onClick={() => router.push("/integrations/create?type=custom")}>
          Add Integration
        </Button>
      </div>

      {rows.length > 0 && (!row || !mapping) && <p className="text-sm text-[var(--text-body)]">Loading…</p>}

      {row && mapping && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {/* ───────── LEFT ───────── */}
          <div className="min-w-0 space-y-4">
            <div className={`${card} space-y-3`}>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="min-w-0 flex-1 truncate font-semibold">{row.target.storeName || row.label || `Integration #${row.id}`}</h2>
                {row.blockedAt ? <Pill tone="danger">disabled</Pill> : <Pill tone="success">{row.state}</Pill>}
                {staff && (
                  <Button size="sm" variant={row.blockedAt ? "success" : "danger"} loading={busy === "block"} onClick={() => void toggleBlock()}>
                    {row.blockedAt ? "Enable" : "Disable"}
                  </Button>
                )}
                {!editing && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEName(row.target.storeName ?? "");
                      setEUrl(row.target.storefrontUrl ?? "");
                      setEditing(true);
                    }}
                  >
                    Edit
                  </Button>
                )}
              </div>
              {editing ? (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className={label} htmlFor="io-ename">Store name</label>
                      <input id="io-ename" className={input} maxLength={120} value={eName} onChange={(e) => setEName(e.target.value)} />
                    </div>
                    <div>
                      <label className={label} htmlFor="io-eurl">Store URL</label>
                      <input id="io-eurl" className={input} type="url" dir="ltr" maxLength={500} value={eUrl} onChange={(e) => setEUrl(e.target.value)} />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" loading={busy === "info"} onClick={() => void persist("info")}>
                      Save
                    </Button>
                    <Button size="sm" variant="outline" disabled={busy === "info"} onClick={() => setEditing(false)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  <div className="min-w-0">
                    <dt className="text-xs text-[var(--text-muted)]">Store URL</dt>
                    <dd className="truncate" dir="ltr">{row.target.storefrontUrl || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Country / market</dt>
                    <dd>{row.countryName} · {row.market}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Orders received</dt>
                    <dd>{row.ordersReceived}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Signing</dt>
                    <dd>{row.target.hasSigningSecret ? "required" : "off"}</dd>
                  </div>
                </dl>
              )}
              {row.blockedAt && <p className="text-xs text-danger">Disabled by an administrator — the door rejects requests.</p>}
            </div>

            <div className={`${card} space-y-3`}>
              <h2 className="font-semibold">Credentials</h2>
              <CredField
                title="Token"
                value={token}
                onChange={setToken}
                placeholder="Paste your token (the ?t= value) — or regenerate"
                busy={busy === "token"}
                onRegenerate={() => void regenToken()}
                regenLabel="Regenerate"
              />
              <CredField
                title={`Signing secret${row.target.hasSigningSecret ? " (required)" : ""}`}
                value={secret}
                onChange={setSecret}
                placeholder={row.target.hasSigningSecret ? "Paste your signing secret — or regenerate" : "Optional — generate to require signed requests"}
                busy={busy === "secret"}
                onRegenerate={() => void regenSecret()}
                regenLabel={row.target.hasSigningSecret ? "Regenerate" : "Generate"}
              />
            </div>

            <div className={`${card} space-y-3`}>
              <h2 className="font-semibold">Test order</h2>
              <p className="text-xs text-[var(--text-body)]">Creates a real order — keep the TEST- reference. The cURL below updates live.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {Object.keys(form.top).map((k) => (
                  <div key={k} className="min-w-0">
                    <label className={label} htmlFor={`io-t-${k}`} dir="ltr">{k}</label>
                    <input
                      id={`io-t-${k}`}
                      className={input}
                      value={form.top[k]}
                      onChange={(e) => setForm((f) => ({ ...f, top: { ...f.top, [k]: e.target.value } }))}
                    />
                  </div>
                ))}
              </div>
              {Object.keys(form.line).length > 0 && (
                <div>
                  <div className="mb-1 text-xs font-medium text-[var(--text-body)]">Order line</div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {Object.keys(form.line).map((k) => (
                      <div key={k} className="min-w-0">
                        <label className={label} htmlFor={`io-l-${k}`} dir="ltr">{k}</label>
                        <input
                          id={`io-l-${k}`}
                          className={input}
                          value={form.line[k]}
                          onChange={(e) => setForm((f) => ({ ...f, line: { ...f.line, [k]: e.target.value } }))}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className={`${card} space-y-3`}>
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">cURL</h2>
                <Button size="sm" variant="outline" onClick={() => void copy(curl, "cURL copied.")}>
                  Copy cURL
                </Button>
              </div>
              <pre className="max-h-72 overflow-auto rounded-[var(--radius-md)] bg-[var(--surface-muted)] p-3 text-xs" dir="ltr">{curl}</pre>

              <Button
                variant="accent"
                className="w-full"
                loading={busy === "send"}
                disabled={Boolean(row.blockedAt) || busy === "send" || cool.left > 0}
                onClick={() => void send()}
              >
                {cool.left > 0 ? `Send test order (${cool.left}s)` : "Send test order"}
              </Button>

              {result && (
                <div className={`rounded-[var(--radius-md)] p-3 text-xs ${result.ok ? "bg-success/10" : "bg-danger/10"}`}>
                  <div className="font-medium">
                    {result.ok ? "Accepted" : "Failed"} · HTTP {result.httpStatus ?? "—"}
                    {result.error ? ` · ${result.error}` : ""}
                  </div>
                  {result.response && (
                    <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap" dir="ltr">{result.response}</pre>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* ───────── RIGHT: payload schema ───────── */}
          <div className="min-w-0 space-y-3">
            <MappingEditor
              value={mapping}
              onChange={onMapping}
              typeLabel="Custom"
              endpoint={endpoint}
              signed={signed}
              sampleSku={detail?.products[0]?.code ?? null}
              hideSample
            />
            <Button size="sm" loading={busy === "payload"} onClick={() => void persist("payload")}>
              Save payload
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
