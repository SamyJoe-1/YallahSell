"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { generateAndCopy } from "@/lib/generateAndCopy";
import { friendlyMessage } from "@/lib/useResource";
import {
  fetchQsAttempts,
  fetchQsCallLog,
  fetchQsQuantities,
  fetchQsSettings,
  fetchQsShipments,
  fetchQsTrack,
  qsRetryMove,
  qsRunCycle,
  qsSandboxOrder,
  qsSyncNow,
  saveQsSettings,
  setQsEnabled,
  testQsAccount,
  rotateQsWebhook,
  type QsWebhookSetup,
  deleteQsAccount,
  fetchQsAccounts,
  saveQsAccount,
  type QsAccount,
  type QsAttempt,
  type QsCallLogRow,
  type QsQuantity,
  type QsSandboxResult,
  type QsSettings,
  type QsShipment,
  type QsTrackRow,
} from "@/lib/api/qs";

type Tab = "connection" | "cron" | "attempts" | "shipments" | "bench" | "log";

const input =
  "h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm disabled:cursor-not-allowed disabled:opacity-60";
const card =
  "rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4";
const label = "mb-1 block text-xs font-medium text-[var(--text-body)]";

const when = (iso: string | null): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
};

const list = (v: string): string[] =>
  v.split(",").map((x) => x.trim()).filter(Boolean);

export default function QsIntegrationPage() {
  const [tab, setTab] = React.useState<Tab>("connection");
  const [s, setS] = React.useState<QsSettings | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  React.useEffect(() => {
    let live = true;
    fetchQsSettings()
      .then((r) => live && setS(r))
      .catch((e) => live && setErr(friendlyMessage(e).message));
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">QS Integration</h1>
        {s && (
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              s.enabled
                ? "bg-success/15 text-success"
                : "bg-[var(--surface-muted)] text-[var(--text-body)]"
            }`}
          >
            {s.enabled ? "Enabled" : "Disabled"}
          </span>
        )}
      </div>

      {err && <p className="mb-3 text-sm text-danger">{err}</p>}

      <div className="mb-4 flex flex-wrap gap-2">
        {(
          [
            ["connection", "Connection"],
            ["cron", "Cron"],
            ["attempts", "Attempts"],
            ["shipments", "Shipments"],
            ["bench", "Test bench"],
            ["log", "Call log"],
          ] as Array<[Tab, string]>
        ).map(([k, t]) => (
          <Button
            key={k}
            size="sm"
            variant={tab === k ? "primary" : "outline"}
            onClick={() => setTab(k)}
          >
            {t}
          </Button>
        ))}
      </div>

      {tab === "connection" && s && <ConnectionTab s={s} onChange={setS} />}
      {tab === "cron" && s && <CronTab s={s} onChange={setS} />}
      {tab === "attempts" && <AttemptsTab />}
      {tab === "shipments" && <ShipmentsTab />}
      {tab === "bench" && <BenchTab />}
      {tab === "log" && <LogTab />}
    </div>
  );
}

function useBusy() {
  const [busy, setBusy] = React.useState<string | null>(null);
  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    try {
      await fn();
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(null);
    }
  };
  return { busy, run };
}

// ─────────────────────────────────────────────────────────────────────────────

type AccountDraft = {
  id?: number;
  countryCode: string;
  label: string;
  priority: string;
  baseUrl: string;
  accountNumber: string;
  accessToken: string;
  timeoutMs: string;
  enabled: boolean;
};

const blankDraft = (): AccountDraft => ({
  countryCode: "",
  label: "",
  priority: "100",
  baseUrl: "https://erp.quick-silver.express",
  accountNumber: "",
  accessToken: "",
  timeoutMs: "20000",
  enabled: true,
});

function ConnectionTab({
  s,
  onChange,
}: {
  s: QsSettings;
  onChange: (s: QsSettings) => void;
}) {
  const ro = !s.canEditConnection;
  const [accounts, setAccounts] = React.useState<QsAccount[]>([]);
  const [draft, setDraft] = React.useState<AccountDraft | null>(null);
  const [actor, setActor] = React.useState(s.systemActorId ?? "");
  const [hook, setHook] = React.useState<QsWebhookSetup | null>(null);
  const { busy, run } = useBusy();

  const rotateHook = () =>
    run("hook", async () => {
      setHook(await generateAndCopy(rotateQsWebhook(), (h) => h.token));
      onChange({ ...s, hasWebhook: true });
    });

  const reload = React.useCallback(async () => {
    try {
      setAccounts(await fetchQsAccounts());
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    }
  }, []);
  React.useEffect(() => {
    void reload();
  }, [reload]);

  const edit = (a: QsAccount) =>
    setDraft({
      id: a.id,
      countryCode: a.countryCode,
      label: a.label ?? "",
      priority: String(a.priority),
      baseUrl: a.baseUrl,
      accountNumber: a.accountNumber,
      accessToken: "",
      timeoutMs: String(a.timeoutMs),
      enabled: a.enabled,
    });

  const saveAccount = () =>
    run("account", async () => {
      if (!draft) return;
      await saveQsAccount({
        ...(draft.id ? { id: draft.id } : {}),
        countryCode: draft.countryCode,
        label: draft.label,
        priority: Number(draft.priority),
        baseUrl: draft.baseUrl,
        accountNumber: draft.accountNumber,
        ...(draft.accessToken ? { accessToken: draft.accessToken } : {}),
        timeoutMs: Number(draft.timeoutMs),
        enabled: draft.enabled,
      });
      setDraft(null);
      await reload();
      notify.success("Saved");
    });

  const test = (id: number) =>
    run(`test${id}`, async () => {
      const r = await testQsAccount(id);
      await reload();
      if (r.ok) notify.success(r.message);
      else notify.error(r.message);
    });

  const remove = (a: QsAccount) =>
    run(`del${a.id}`, async () => {
      await deleteQsAccount(a.id);
      await reload();
      notify.success("Deleted");
    });

  const saveActor = () =>
    run("actor", async () => {
      onChange(await saveQsSettings({ systemActorId: actor }));
      notify.success("Saved");
    });

  const toggle = () =>
    run("toggle", async () => {
      onChange(await setQsEnabled(!s.enabled));
      notify.success(s.enabled ? "Disabled" : "Enabled");
    });

  const set = (patch: Partial<AccountDraft>) =>
    setDraft((d) => (d ? { ...d, ...patch } : d));

  return (
    <div className="grid gap-4">
      <section className={card}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-medium">Accounts</h2>
          <Button size="sm" disabled={ro} onClick={() => setDraft(blankDraft())}>
            Add account
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-[var(--text-body)]">
              <tr>
                <th className="p-2">Country</th>
                <th className="p-2">Label</th>
                <th className="p-2">Priority</th>
                <th className="p-2">Account</th>
                <th className="p-2">Status</th>
                <th className="p-2">Test</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id} className="border-t border-[var(--border)]">
                  <td className="p-2 font-mono">{a.countryCode}</td>
                  <td className="p-2">{a.label ?? "—"}</td>
                  <td className="p-2">{a.priority}</td>
                  <td className="p-2 font-mono">{a.accountNumber}</td>
                  <td className="p-2">{a.enabled ? "Enabled" : "Disabled"}</td>
                  <td className={`p-2 text-xs ${a.lastTestOk ? "text-success" : a.lastTestOk === false ? "text-danger" : ""}`}>
                    {a.lastTestAt ? `${a.lastTestOk ? "OK" : "Failed"} · ${when(a.lastTestAt)}` : "—"}
                  </td>
                  <td className="flex flex-wrap justify-end gap-2 p-2">
                    <Button size="sm" variant="outline" disabled={ro} loading={busy === `test${a.id}`} onClick={() => test(a.id)}>
                      Test
                    </Button>
                    <Button size="sm" variant="outline" disabled={ro} onClick={() => edit(a)}>
                      Edit
                    </Button>
                    <Button size="sm" variant="danger" disabled={ro} loading={busy === `del${a.id}`} onClick={() => remove(a)}>
                      Delete
                    </Button>
                  </td>
                </tr>
              ))}
              {accounts.length === 0 && (
                <tr>
                  <td className="p-3 text-[var(--text-body)]" colSpan={7}>
                    No accounts.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {draft && (
        <section className={card}>
          <h2 className="mb-3 font-medium">{draft.id ? "Edit account" : "New account"}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <span className={label}>Country</span>
              <input className={input} disabled={ro} value={draft.countryCode} maxLength={2} placeholder="SA" onChange={(e) => set({ countryCode: e.target.value.toUpperCase() })} />
            </div>
            <div>
              <span className={label}>Label</span>
              <input className={input} disabled={ro} value={draft.label} onChange={(e) => set({ label: e.target.value })} />
            </div>
            <div>
              <span className={label}>Priority</span>
              <input className={input} disabled={ro} inputMode="numeric" value={draft.priority} onChange={(e) => set({ priority: e.target.value.replace(/\D/g, "") })} />
            </div>
            <div>
              <span className={label}>Account number</span>
              <input className={input} disabled={ro} value={draft.accountNumber} onChange={(e) => set({ accountNumber: e.target.value })} />
            </div>
            <div>
              <span className={label}>Access token</span>
              <input
                className={input}
                disabled={ro}
                type="password"
                autoComplete="new-password"
                value={draft.accessToken}
                placeholder={draft.id ? "••••••••" : ""}
                onChange={(e) => set({ accessToken: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <span className={label}>Base URL</span>
              <input className={input} disabled={ro} value={draft.baseUrl} onChange={(e) => set({ baseUrl: e.target.value })} />
            </div>
            <div>
              <span className={label}>Timeout (ms)</span>
              <input className={input} disabled={ro} value={draft.timeoutMs} onChange={(e) => set({ timeoutMs: e.target.value })} />
            </div>
            <label className="flex items-end gap-2 pb-2 text-sm">
              <input type="checkbox" disabled={ro} checked={draft.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
              Enabled
            </label>
          </div>
          <div className="mt-3 flex gap-2">
            <Button size="sm" disabled={ro} onClick={saveAccount} loading={busy === "account"}>
              Save
            </Button>
            <Button size="sm" variant="outline" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </section>
      )}

      <section className={card}>
        <h2 className="mb-2 font-medium">Webhook</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={ro} onClick={rotateHook} loading={busy === "hook"}>
            {s.hasWebhook ? "New token" : "Generate token"}
          </Button>
        </div>
        {hook && (
          <div className="mt-3 grid gap-2">
            {(
              [
                ["URL", hook.url],
                ["Header", hook.headerName],
                ["Token", hook.token],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="flex items-center gap-2">
                <span className={`${label} mb-0 w-14 shrink-0`}>{k}</span>
                <input className={`${input} min-w-0 flex-1 font-mono text-xs`} readOnly value={v} onFocus={(e) => e.target.select()} />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void navigator.clipboard?.writeText(v);
                    notify.success("Copied");
                  }}
                >
                  Copy
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <span className={label}>System user ID</span>
            <input className={`${input} w-40`} disabled={ro} value={actor} onChange={(e) => setActor(e.target.value)} />
          </div>
          <Button size="sm" disabled={ro || !actor} onClick={saveActor} loading={busy === "actor"}>
            Save
          </Button>
          <Button
            size="sm"
            variant={s.enabled ? "danger" : "primary"}
            disabled={ro}
            onClick={toggle}
            loading={busy === "toggle"}
          >
            {s.enabled ? "Disable" : "Enable"}
          </Button>
        </div>
      </section>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function CronTab({
  s,
  onChange,
}: {
  s: QsSettings;
  onChange: (s: QsSettings) => void;
}) {
  const ro = !s.canEditCron;
  const [cronOn, setCronOn] = React.useState(s.cronEnabled);
  const [interval, setIntervalMin] = React.useState(String(s.cronIntervalMin));
  const [attempts, setAttempts] = React.useState(String(s.maxPushAttempts));
  const [delivered, setDelivered] = React.useState(s.deliveredCodes.join(", "));
  const [returned, setReturned] = React.useState(s.returnedCodes.join(", "));
  const [cancelled, setCancelled] = React.useState(s.cancelledCodes.join(", "));
  const { busy, run } = useBusy();

  const save = () =>
    run("save", async () => {
      onChange(
        await saveQsSettings({
          cronEnabled: cronOn,
          cronIntervalMin: Number(interval),
          maxPushAttempts: Number(attempts),
          deliveredCodes: list(delivered),
          returnedCodes: list(returned),
          cancelledCodes: list(cancelled),
        }),
      );
      notify.success("Saved");
    });

  const cron = () =>
    run("cron", async () => {
      const r = await qsRunCycle();
      onChange(await fetchQsSettings());
      notify.success(r.summary);
    });

  const sync = () =>
    run("sync", async () => {
      const r = await qsSyncNow();
      notify.success(
        r.error ?? `Checked ${r.checked}: ${r.delivered} delivered, ${r.returned} returned, ${r.cancelled} cancelled`,
      );
    });

  return (
    <div className="grid gap-4">
      <section className={card}>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex items-end gap-2 pb-2 text-sm">
            <input type="checkbox" disabled={ro} checked={cronOn} onChange={(e) => setCronOn(e.target.checked)} />
            Enabled
          </label>
          <div>
            <span className={label}>Every (minutes)</span>
            <input className={input} disabled={ro} value={interval} onChange={(e) => setIntervalMin(e.target.value)} />
          </div>
          <div>
            <span className={label}>Max attempts</span>
            <input className={input} disabled={ro} value={attempts} onChange={(e) => setAttempts(e.target.value)} />
          </div>
          <div>
            <span className={label}>Delivered words</span>
            <input className={input} disabled={ro} value={delivered} onChange={(e) => setDelivered(e.target.value)} />
          </div>
          <div>
            <span className={label}>Returned words</span>
            <input className={input} disabled={ro} value={returned} onChange={(e) => setReturned(e.target.value)} />
          </div>
          <div>
            <span className={label}>Cancelled words</span>
            <input className={input} disabled={ro} value={cancelled} onChange={(e) => setCancelled(e.target.value)} />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={ro} onClick={save} loading={busy === "save"}>
            Save
          </Button>
          <Button size="sm" variant="outline" disabled={ro} onClick={cron} loading={busy === "cron"}>
            Run now
          </Button>
          <Button size="sm" variant="outline" disabled={ro} onClick={sync} loading={busy === "sync"}>
            Sync now
          </Button>
          <span className="text-xs text-[var(--text-body)]">
            {when(s.lastCronAt)} {s.lastCronSummary && `— ${s.lastCronSummary}`}
          </span>
        </div>
      </section>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function BenchTab() {
  const [accounts, setAccounts] = React.useState<QsAccount[]>([]);
  const [accountId, setAccountId] = React.useState<number | null>(null);
  React.useEffect(() => {
    fetchQsAccounts()
      .then((r) => {
        setAccounts(r);
        setAccountId((cur) => cur ?? r[0]?.id ?? null);
      })
      .catch(() => undefined);
  }, []);
  const [skus, setSkus] = React.useState("test002, test003");
  const [qty, setQty] = React.useState<QsQuantity[] | null>(null);
  const [awbs, setAwbs] = React.useState("QS001700185, QS001700184");
  const [track, setTrack] = React.useState<QsTrackRow[] | null>(null);
  const [sku, setSku] = React.useState("test002");
  const [pieces, setPieces] = React.useState("1");
  const [skip, setSkip] = React.useState(false);
  const [ref, setRef] = React.useState("");
  const [res, setRes] = React.useState<QsSandboxResult | null>(null);
  const { busy, run } = useBusy();

  return (
    <div className="grid gap-4">
      <select
        className={`${input} max-w-[220px]`}
        value={accountId ?? ""}
        onChange={(e) => setAccountId(Number(e.target.value))}
      >
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.countryCode} {a.label ? `· ${a.label}` : ""}
          </option>
        ))}
      </select>
      <section className={card}>
        <h2 className="mb-2 font-medium">Quantity</h2>
        <div className="flex flex-wrap gap-2">
          <input className={`${input} max-w-md`} value={skus} onChange={(e) => setSkus(e.target.value)} />
          <Button size="sm" loading={busy === "q"} disabled={accountId === null} onClick={() => run("q", async () => setQty(await fetchQsQuantities(accountId!, list(skus))))}>
            Check
          </Button>
        </div>
        {qty && (
          <ul className="mt-3 text-sm">
            {qty.map((q) => (
              <li key={q.sku} className={q.found ? "" : "text-danger"}>
                <span className="font-mono">{q.sku}</span> —{" "}
                {q.found ? `${q.name}: ${q.available}` : q.message}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card}>
        <h2 className="mb-2 font-medium">Track</h2>
        <div className="flex flex-wrap gap-2">
          <input className={`${input} max-w-md`} value={awbs} onChange={(e) => setAwbs(e.target.value)} />
          <Button size="sm" loading={busy === "t"} disabled={accountId === null} onClick={() => run("t", async () => setTrack(await fetchQsTrack(accountId!, list(awbs))))}>
            Track
          </Button>
        </div>
        {track && (
          <ul className="mt-3 text-sm">
            {track.map((t) => (
              <li key={t.awb}>
                <span className="font-mono">{t.awb}</span> — {t.code} / {t.substatus} → <b>{t.orderStatus.toUpperCase()}</b>
                {t.hold && <span className="text-warning"> · cancelled at QS</span>}
                {!t.recognised && <span className="text-warning"> · unknown code</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card}>
        <h2 className="mb-2 font-medium">Test order</h2>
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <span className={label}>SKU</span>
            <input className={input} value={sku} onChange={(e) => setSku(e.target.value)} />
          </div>
          <div>
            <span className={label}>Pieces</span>
            <input className={input} value={pieces} onChange={(e) => setPieces(e.target.value)} />
          </div>
          <div>
            <span className={label}>Reference</span>
            <input className={input} value={ref} onChange={(e) => setRef(e.target.value)} />
          </div>
          <label className="flex items-end gap-2 pb-2 text-sm">
            <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} />
            Skip stock check
          </label>
        </div>
        <div className="mt-3">
          <Button
            size="sm"
            loading={busy === "s"}
            disabled={accountId === null}
            onClick={() =>
              run("s", async () =>
                setRes(
                  await qsSandboxOrder({
                    accountId: accountId!,
                    name: "Sandbox Test",
                    mobile: "0590232123",
                    city: "Riyadh",
                    area: "Al Olaiya",
                    address: "Sandbox street 1",
                    codAmount: 100,
                    items: [{ sku, pieces: Number(pieces) || 1, price: 100 }],
                    skipStockCheck: skip,
                    reference: ref || undefined,
                  }),
                ),
              )
            }
          >
            Send
          </Button>
        </div>
        {res && (
          <p className={`mt-3 text-sm ${res.ok ? "text-success" : "text-danger"}`}>
            {res.message}
            {res.awb && <> — <span className="font-mono">{res.awb}</span></>}
          </p>
        )}
      </section>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function Pager({
  page,
  pages,
  onPage,
}: {
  page: number;
  pages: number;
  onPage: (p: number) => void;
}) {
  return (
    <div className="mt-3 flex items-center gap-2 text-sm">
      <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Prev
      </Button>
      <span>
        {page} / {pages}
      </span>
      <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next
      </Button>
    </div>
  );
}

const SOURCE: Record<string, string> = { manual: "Manual", bulk: "Bulk", auto: "Auto" };

function AttemptsTab() {
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState("");
  const [day, setDay] = React.useState("");
  const [failed, setFailed] = React.useState(false);
  const [rows, setRows] = React.useState<QsAttempt[]>([]);
  const [pages, setPages] = React.useState(1);
  const [err, setErr] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);
  const { busy, run } = useBusy();

  React.useEffect(() => {
    let live = true;
    fetchQsAttempts(page, search, day, failed)
      .then((r) => {
        if (!live) return;
        setRows(r.items);
        setPages(r.pageInfo.totalPages);
        setErr(null);
      })
      .catch((e) => live && setErr(friendlyMessage(e).message));
    return () => {
      live = false;
    };
  }, [page, search, day, failed, tick]);

  const retry = (orderId: string) =>
    run(orderId, async () => {
      const [r] = await qsRetryMove([orderId]);
      if (r?.moved || r?.outcome === "pushed" || r?.outcome === "already") {
        notify.success(r.moved ? "Moved to DIP" : r.message);
      } else {
        notify.error(r?.message ?? "Failed");
      }
      setTick((t) => t + 1);
    });

  return (
    <section className={card}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          className={`${input} max-w-xs`}
          placeholder="Order ID / AWB"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <input
          type="date"
          className={`${input} max-w-[170px]`}
          value={day}
          onChange={(e) => {
            setDay(e.target.value);
            setPage(1);
          }}
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={failed}
            onChange={(e) => {
              setFailed(e.target.checked);
              setPage(1);
            }}
          />
          Failed only
        </label>
      </div>
      {err && <p className="text-sm text-danger">{err}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-[var(--text-body)]">
            <tr>
              <th className="p-2">When</th>
              <th className="p-2">Order</th>
              <th className="p-2">By</th>
              <th className="p-2">Result</th>
              <th className="p-2">AWB</th>
              <th className="p-2">Feedback</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-[var(--border)]">
                <td className="p-2 text-xs">{when(r.createdAt)}</td>
                <td className="p-2 font-mono">#{r.orderId}</td>
                <td className="p-2">{SOURCE[r.source] ?? r.source}</td>
                <td className={`p-2 ${r.ok ? "text-success" : "text-danger"}`}>
                  {r.ok ? "Moved" : "Failed"}
                </td>
                <td className="p-2 font-mono">{r.awb ?? "—"}</td>
                <td className="max-w-xs p-2 text-xs text-danger">{r.message ?? ""}</td>
                <td className="p-2">
                  {!r.ok && r.orderStatus === "wfd" && (
                    <Button size="sm" variant="outline" loading={busy === r.orderId} onClick={() => retry(r.orderId)}>
                      Retry
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td className="p-3 text-[var(--text-body)]" colSpan={7}>
                  No attempts.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager page={page} pages={pages} onPage={setPage} />
    </section>
  );
}

function ShipmentsTab() {
  const [page, setPage] = React.useState(1);
  const [state, setState] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [day, setDay] = React.useState("");
  const [rows, setRows] = React.useState<QsShipment[]>([]);
  const [pages, setPages] = React.useState(1);
  const [err, setErr] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);
  const { busy, run } = useBusy();

  React.useEffect(() => {
    let live = true;
    fetchQsShipments(page, state, search, day)
      .then((r) => {
        if (!live) return;
        setRows(r.items);
        setPages(r.pageInfo.totalPages);
        setErr(null);
      })
      .catch((e) => live && setErr(friendlyMessage(e).message));
    return () => {
      live = false;
    };
  }, [page, state, search, day, tick]);

  const retry = (orderId: string) =>
    run(orderId, async () => {
      const [r] = await qsRetryMove([orderId]);
      if (r?.moved) notify.success("Moved to DIP");
      else notify.error(r?.message ?? "Failed");
      setTick((t) => t + 1);
    });

  return (
    <section className={card}>
      <div className="mb-3 flex flex-wrap gap-2">
        <select
          className={`${input} max-w-[180px]`}
          value={state}
          onChange={(e) => {
            setState(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All</option>
          {["pushing", "pushed", "out_of_stock", "failed", "delivered", "returned", "cancelled"].map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
        <input
          className={`${input} max-w-xs`}
          placeholder="Order ID / AWB"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <input
          type="date"
          className={`${input} max-w-[170px]`}
          value={day}
          onChange={(e) => {
            setDay(e.target.value);
            setPage(1);
          }}
        />
      </div>
      {err && <p className="text-sm text-danger">{err}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-[var(--text-body)]">
            <tr>
              <th className="p-2">Order</th>
              <th className="p-2">Country</th>
              <th className="p-2">AWB</th>
              <th className="p-2">State</th>
              <th className="p-2">QS status</th>
              <th className="p-2">Tries</th>
              <th className="p-2">Problem</th>
              <th className="p-2">Created</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-[var(--border)]">
                <td className="p-2 font-mono">#{r.orderId}</td>
                <td className="p-2">{r.countryCode ?? "—"}</td>
                <td className="p-2 font-mono">{r.awb ?? "—"}</td>
                <td className="p-2">{r.state}</td>
                <td className="p-2">
                  {r.qsStatusCode ? `${r.qsStatusCode} / ${r.qsSubstatus ?? ""}` : "—"}
                </td>
                <td className="p-2">{r.attempts}</td>
                <td className="max-w-xs p-2 text-xs text-danger">{r.moveError ?? r.lastError ?? ""}</td>
                <td className="p-2 text-xs">{when(r.createdAt)}</td>
                <td className="p-2">
                  {(r.state === "failed" || r.state === "out_of_stock" || (r.state === "pushed" && !r.orderMovedAt)) && (
                    <Button size="sm" variant="outline" loading={busy === r.orderId} onClick={() => retry(r.orderId)}>
                      Retry
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td className="p-3 text-[var(--text-body)]" colSpan={9}>
                  No shipments.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager page={page} pages={pages} onPage={setPage} />
    </section>
  );
}

function LogTab() {
  const [page, setPage] = React.useState(1);
  const [rows, setRows] = React.useState<QsCallLogRow[]>([]);
  const [pages, setPages] = React.useState(1);
  const [open, setOpen] = React.useState<string | null>(null);

  React.useEffect(() => {
    let live = true;
    fetchQsCallLog(page)
      .then((r) => {
        if (!live) return;
        setRows(r.items);
        setPages(r.pageInfo.totalPages);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [page]);

  return (
    <section className={card}>
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-[var(--text-body)]">
          <tr>
            <th className="p-2">When</th>
            <th className="p-2">Endpoint</th>
            <th className="p-2">Order</th>
            <th className="p-2">Result</th>
            <th className="p-2">ms</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <React.Fragment key={r.id}>
              <tr
                className="cursor-pointer border-t border-[var(--border)]"
                onClick={() => setOpen(open === r.id ? null : r.id)}
              >
                <td className="p-2 text-xs">{when(r.createdAt)}</td>
                <td className="p-2 font-mono text-xs">{r.endpoint}</td>
                <td className="p-2">{r.orderId ? `#${r.orderId}` : "—"}</td>
                <td className={`p-2 ${r.ok ? "text-success" : "text-danger"}`}>
                  {r.ok ? "ok" : `${r.qsCode ?? ""} ${r.error ?? ""}`}
                </td>
                <td className="p-2">{r.durationMs}</td>
              </tr>
              {open === r.id && (
                <tr>
                  <td colSpan={5} className="bg-[var(--surface-muted)] p-3">
                    <pre className="whitespace-pre-wrap break-all text-xs">
                      {r.request}
                      {"\n\n"}
                      {r.response}
                    </pre>
                  </td>
                </tr>
              )}
            </React.Fragment>
          ))}
        </tbody>
      </table>
      <Pager page={page} pages={pages} onPage={setPage} />
    </section>
  );
}
