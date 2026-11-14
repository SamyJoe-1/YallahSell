"use client";

import * as React from "react";
import { MappingEditor } from "@/components/integrations/MappingEditor";
import { buildCurl, type MappingValue } from "@/components/integrations/sampleRequest";
import { Pill } from "@/components/table/cells";
import { Button } from "@/components/ui/Button";
import { card, input, label } from "@/components/custom-platform/shared";
import { notify } from "@/lib/notify";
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
import { TestButton } from "./TestButton";

const sh = (s: string): string => s.replace(/'/g, "'\\''");

/** Sample values for the live test form, keyed by our canonical field key (reference is prefixed TEST-). */
const SAMPLE: Record<string, string> = {
  Reference: `TEST-${Date.now().toString(36).toUpperCase()}`,
  Name: "Test Customer",
  Phone: "0501234567",
  City: "Riyadh",
  Address: "12 Example Street",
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

/**
 * Insert Order. Picks one of the merchant's CUSTOM integrations, shows its full cURL
 * (token + signing secret typed in by the user — we never store or return them again), a
 * live form wired to the cURL variables, and sends a real test order through the real door.
 * The payload mapping (extra fields included) is editable here, same as the integration's edit page.
 * `staff` additionally gets enable/disable; everything else is identical for merchant and admin.
 */
export function InsertOrderPanel({ merchantId, staff }: { merchantId: string | null; staff: boolean }) {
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

  // The merchant's custom integrations (server-scoped to the caller; staff filter by merchant).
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

  // Switching integration clears the typed credentials and the last result (a token belongs to ONE integration).
  const select = (id: string): void => {
    if (id === sel) return;
    setDetail(null);
    setToken("");
    setSecret("");
    setResult(null);
    setSel(id);
  };

  const row = detail?.integration ?? null;
  const signed = Boolean(row?.target.hasSigningSecret) || secret.trim() !== "";
  const endpoint = row?.webhookPath ?? null;

  // Re-seed the form when the payload mapping (names / extra fields) is edited.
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
    // Replace the generated sample BODY with the live form body, and fill typed secrets.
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
      const r = await rotateIntegrationSecret(sel);
      const t = new URL(r.webhookUrl).searchParams.get("t") ?? "";
      setToken(t);
      notify.success("New token generated and filled in below. It is shown only now — store it.");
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
      setSecret((await rotateIntegrationSigningSecret(sel)).signingSecret);
      notify.success("New signing secret generated and filled in below. It is shown only now — store it.");
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(null);
    }
  };

  const saveMapping = async (): Promise<void> => {
    if (!row || !mapping) return;
    setBusy("save");
    try {
      await saveIntegration({
        id: row.id,
        label: row.label ?? undefined,
        type: row.type,
        market: row.market,
        countryId: row.countryId,
        feeProfileId: row.feeProfileId,
        userId: staff ? row.userId : undefined,
        storeName: row.target.storeName ?? undefined,
        storefrontUrl: row.target.storefrontUrl ?? undefined,
        mapping: {
          fields: mapping.fields.map((l) => ({ key: l.key, parameter: l.parameter })),
          products: mapping.products.map((l) => ({ key: l.key, parameter: l.parameter })),
          extras: mapping.extras.map((l) => ({ key: l.key, parameter: l.parameter })),
        },
        skuIds: detail?.products.map((p) => p.skuId),
      });
      notify.success("Payload saved");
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
      notify.error("Paste the token first (or generate a new one).");
      return;
    }
    if (row?.target.hasSigningSecret && !secret.trim()) {
      notify.error("This integration requires signing — paste the signing secret (or generate a new one).");
      return;
    }
    try {
      const r = await sendTestOrder({
        integrationId: sel,
        token: token.trim(),
        signingSecret: secret.trim() || undefined,
        bodyJson: JSON.stringify(body),
      });
      setResult(r);
      if (r.ok) notify.success("Test order accepted. It is processed like any other order — look for the TEST- reference.");
      else notify.error(`Test order failed: ${r.error ?? "unknown error"}`);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    }
  };

  if (err) return <p className="text-sm text-danger">{err}</p>;
  if (!rows) return <p className="text-sm text-[var(--text-body)]">Loading…</p>;
  if (rows.length === 0)
    return (
      <div className={card}>
        <p className="text-sm text-[var(--text-body)]">
          No Custom integration yet. Create one under Stores → Integrations (type: Custom), then come back here.
        </p>
      </div>
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Custom integrations">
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
      </div>

      {!row || !mapping ? (
        <p className="text-sm text-[var(--text-body)]">Loading…</p>
      ) : (
        <>
          <div className={`${card} space-y-3`}>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold">{row.target.storeName || row.label || `Integration #${row.id}`}</h2>
              {row.blockedAt ? <Pill tone="danger">disabled</Pill> : <Pill tone="success">{row.state}</Pill>}
              {staff && (
                <Button
                  size="sm"
                  variant={row.blockedAt ? "success" : "danger"}
                  className="ms-auto"
                  loading={busy === "block"}
                  onClick={() => void toggleBlock()}
                >
                  {row.blockedAt ? "Enable integration" : "Disable integration"}
                </Button>
              )}
            </div>
            <dl className="grid gap-3 sm:grid-cols-4 text-sm">
              <div>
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
            {row.blockedAt && (
              <p className="text-xs text-danger">This integration is disabled by an administrator; the door rejects requests.</p>
            )}
          </div>

          <div className={`${card} space-y-3`}>
            <h2 className="font-semibold">Credentials</h2>
            <p className="text-xs text-[var(--text-body)]">
              The token and signing secret are never stored in readable form, so type or paste them here. Forgot them?
              Generate new ones — the old ones stop working at once.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={label} htmlFor="io-token">Token (the ?t= value)</label>
                <div className="flex gap-2">
                  <input id="io-token" className={input} dir="ltr" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
                  <Button size="sm" variant="outline" loading={busy === "token"} onClick={() => void regenToken()}>
                    Regenerate
                  </Button>
                </div>
              </div>
              <div>
                <label className={label} htmlFor="io-secret">
                  Signing secret {row.target.hasSigningSecret ? "(required)" : "(optional)"}
                </label>
                <div className="flex gap-2">
                  <input id="io-secret" className={input} type="password" dir="ltr" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} />
                  <Button size="sm" variant="outline" loading={busy === "secret"} onClick={() => void regenSecret()}>
                    {row.target.hasSigningSecret ? "Regenerate" : "Generate"}
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <div className={`${card} space-y-3`}>
            <h2 className="font-semibold">Test order</h2>
            <p className="text-xs text-[var(--text-body)]">
              Fill the values, then send. This creates a REAL order in your account through the real door — keep the
              TEST- reference so you can find and cancel it. Editing a field below updates the cURL live.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {Object.keys(form.top).map((k) => (
                <div key={k}>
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
                <div className="grid gap-3 sm:grid-cols-3">
                  {Object.keys(form.line).map((k) => (
                    <div key={k}>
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
            <div className="flex flex-wrap items-center gap-2">
              <TestButton limited={!staff} label="Send test order" disabled={Boolean(row.blockedAt)} onSend={send} />
              <Button size="sm" variant="outline" onClick={() => void copy(JSON.stringify(body, null, 2), "JSON body copied.")}>
                Copy JSON body
              </Button>
            </div>
            {result && (
              <div className={`rounded-[var(--radius-md)] p-3 text-xs ${result.ok ? "bg-success/10" : "bg-danger/10"}`}>
                <div className="font-medium">
                  {result.ok ? "Accepted" : "Failed"} · HTTP {result.httpStatus ?? "—"}
                  {result.error ? ` · ${result.error}` : ""}
                </div>
                {result.response && (
                  <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap" dir="ltr">{result.response}</pre>
                )}
              </div>
            )}
          </div>

          <div className={`${card} space-y-2`}>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">cURL</h2>
              <Button size="sm" variant="outline" onClick={() => void copy(curl, "cURL copied.")}>
                Copy cURL
              </Button>
            </div>
            <pre className="overflow-auto rounded-[var(--radius-md)] bg-[var(--surface-muted)] p-3 text-xs" dir="ltr">{curl}</pre>
          </div>

          <div className={`${card} space-y-3`}>
            <h2 className="font-semibold">Payload</h2>
            <p className="text-xs text-[var(--text-body)]">
              Rename the parameters your system sends and add extra fields. Save to apply.
            </p>
            <MappingEditor
              value={mapping}
              onChange={onMapping}
              typeLabel="Custom"
              endpoint={endpoint}
              signed={signed}
              sampleSku={detail?.products[0]?.code ?? null}
            />
            <Button size="sm" loading={busy === "save"} onClick={() => void saveMapping()}>
              Save payload
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
