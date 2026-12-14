"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  type CpDelivery,
  type CpHook,
  type CpHookTest,
  type CpMethod,
  type CustomPlatform,
} from "@/lib/api/customPlatform";
import { cpApi } from "@/lib/api/cpApi";
import { useCooldown } from "@/components/api-manager/TestButton";
import { card, input, label, when } from "./shared";

/**
 * Order-status webhook. Every status change of the store's merchant's orders is
 * sent as the SAME four-key body — nothing to map, nothing per status. The only
 * settings are method + endpoint; a successful test request unlocks Enable.
 */
export function WebhookPanel({ platform, staff = true }: { platform: CustomPlatform; staff?: boolean }) {
  const api = React.useMemo(() => cpApi(staff), [staff]);
  const cool = useCooldown(!staff);
  const [hook, setHook] = React.useState<CpHook | null>(null);
  const [rows, setRows] = React.useState<CpDelivery[]>([]);
  const [method, setMethod] = React.useState<CpMethod>("POST");
  const [path, setPath] = React.useState("");
  // null = untouched, so the box keeps showing the auto-filled sample.
  const [body, setBody] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<"save" | "test" | "toggle" | null>(null);
  const [lastTest, setLastTest] = React.useState<CpHookTest | null>(null);
  const [loadErr, setLoadErr] = React.useState<string | null>(null);

  const adopt = (h: CpHook): void => {
    setHook(h);
    setMethod(h.method);
    setPath(h.path);
  };

  React.useEffect(() => {
    let live = true;
    Promise.all([api.fetchHook(platform.id), api.fetchHookDeliveries(platform.id)])
      .then(([h, d]) => {
        if (!live) return;
        adopt(h);
        setRows(d);
      })
      .catch((e) => live && setLoadErr(friendlyMessage(e).message));
    return () => {
      live = false;
    };
  }, [platform.id, api]);

  if (loadErr) return <p className="text-sm text-danger">{loadErr}</p>;
  if (!hook) return <p className="text-sm text-[var(--text-body)]">Loading…</p>;

  const dirty = method !== hook.method || path !== hook.path;

  const testBody = body ?? JSON.stringify(hook.sample, null, 2);

  const save = async (): Promise<boolean> => {
    setBusy("save");
    try {
      adopt(await api.saveHook(platform.id, method, path));
      return true;
    } catch (e) {
      notify.error(friendlyMessage(e).message);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const test = async (): Promise<void> => {
    if (!(await save())) return;
    setBusy("test");
    try {
      cool.start();
      const r = await api.testHook(platform.id, testBody);
      adopt(r.hook);
      setLastTest(r);
      if (r.ok) notify.success(`Test passed (HTTP ${r.httpStatus}). You can enable the webhook now.`);
      else notify.error(`Test failed: ${r.error ?? `HTTP ${r.httpStatus}`}`);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(null);
    }
  };

  const toggle = async (): Promise<void> => {
    setBusy("toggle");
    try {
      adopt(await api.setHookEnabled(platform.id, !hook.enabled));
      setRows(await api.fetchHookDeliveries(platform.id));
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(null);
    }
  };

  const canEnable = hook.tested && !dirty;

  return (
    <div className="space-y-4">
      <div className={card}>
        <p className="mb-3 text-xs text-[var(--text-body)]">
          Whenever ANY order of <b>{platform.marketerName ?? "the merchant"}</b> changes status, one request is sent to the
          endpoint below (retried with backoff if it fails). Orders, stock and reports are never touched.
        </p>
        <div className="grid gap-3 sm:grid-cols-[7rem_1fr]">
          <div>
            <label className={label} htmlFor="hk-method">
              Method
            </label>
            <select id="hk-method" className={input} value={method} onChange={(e) => setMethod(e.target.value as CpMethod)}>
              {(["POST", "PUT", "PATCH"] as CpMethod[]).map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="hk-path">
              Endpoint
            </label>
            <div className="flex items-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]">
              <span className="max-w-[45%] truncate ps-3 text-sm text-[var(--text-body)]" dir="ltr">
                {platform.baseUrl}/
              </span>
              <input
                id="hk-path"
                className="h-10 min-w-0 flex-1 bg-transparent px-1 text-sm outline-none"
                dir="ltr"
                placeholder="orders/status"
                value={path}
                onChange={(e) => setPath(e.target.value.replace(/^\/+/, ""))}
              />
            </div>
          </div>
        </div>

        <div className="mt-4">
          <label className={label} htmlFor="hk-body">
            Test request body (editable)
          </label>
          <textarea
            id="hk-body"
            className="w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 font-mono text-xs outline-none"
            dir="ltr"
            rows={7}
            maxLength={4000}
            spellCheck={false}
            value={testBody}
            onChange={(e) => setBody(e.target.value)}
          />
          <p className="mt-1 text-xs text-[var(--text-body)]">
            reference = our order ID · ext_reference = their order number (null if the order has none) · status_from /
            status_to = our status names.
          </p>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={!dirty || busy !== null} loading={busy === "save"} onClick={() => void save()}>
            Save
          </Button>
          <Button size="sm" variant="accent" disabled={busy !== null || cool.left > 0} loading={busy === "test"} onClick={() => void test()}>
            {(dirty ? "Save & send test request" : "Send test request") + (cool.left > 0 ? ` (${cool.left}s)` : "")}
          </Button>
          {staff && (
          <Button
            size="sm"
            variant={hook.enabled ? "danger" : "success"}
            disabled={busy !== null || (!hook.enabled && !canEnable)}
            loading={busy === "toggle"}
            title={!hook.enabled && !canEnable ? "A successful test request with the current settings is required" : undefined}
            onClick={() => void toggle()}
          >
            {hook.enabled ? "Disable webhook" : "Enable webhook"}
          </Button>
          )}
          <span className="text-xs text-[var(--text-body)]">
            {hook.enabled ? "ON — only changes from now on are sent" : "OFF"} ·{" "}
            {dirty ? "Unsaved changes" : hook.tested ? `Tested ${when(hook.testedAt)}` : "Not tested with these settings"} ·{" "}
            {hook.pending} waiting · {hook.dead} failed for good
          </span>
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

      <div className={card}>
        <h2 className="mb-2 font-semibold">Recent calls</h2>
        {rows.length === 0 ? (
          <p className="text-sm text-[var(--text-body)]">Nothing sent yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[var(--text-body)]">
                <tr>
                  <th className="py-1 text-start">When</th>
                  <th className="text-start">Order</th>
                  <th className="text-start">Status</th>
                  <th className="text-start">Result</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.id} className="border-t border-[var(--border)]">
                    <td className="py-1 whitespace-nowrap">{when(d.createdAt)}</td>
                    <td>#{d.orderId}</td>
                    <td className="whitespace-nowrap">
                      {d.statusFrom} → {d.status}
                    </td>
                    <td className={d.state === "done" ? "text-success" : d.state === "dead" ? "text-danger" : ""}>
                      {d.state} · {d.attempts}x{d.httpStatus ? ` · HTTP ${d.httpStatus}` : ""}
                      <details className="mt-1 text-[var(--text-body)]">
                        <summary className="cursor-pointer text-primary-500">Payload &amp; response</summary>
                        <div className="mt-1 font-medium">Sent</div>
                        <pre className="max-h-40 overflow-auto rounded bg-[var(--surface-muted)] p-2" dir="ltr">
                          {d.payloadJson ? JSON.stringify(JSON.parse(d.payloadJson), null, 2) : "—"}
                        </pre>
                        <div className="mt-1 font-medium">Their answer</div>
                        <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-[var(--surface-muted)] p-2" dir="ltr">
                          {d.error ?? (d.state === "done" ? "OK" : "No response recorded for this call.")}
                        </pre>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
