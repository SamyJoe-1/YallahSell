"use client";

import * as React from "react";
import { CheckCircle2, Clock, Copy, ExternalLink, Globe, RefreshCw, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  checkStoreDomain,
  connectStoreDomain,
  fetchStoreDomain,
  removeStoreDomain,
  type StoreDomainInfo,
} from "@/lib/api/landing";
import { Panel } from "./hub-ui";
import { useDashboardUser } from "@/components/shell/DashboardShell";

/**
 * 090 — My Store → Domain. Three states, one screen:
 *   no domain   → type it, Connect
 *   pending     → the ONE CNAME record to add (copy buttons), Check
 *   active      → green, open link, Remove
 * While pending the tab re-checks by itself every 30s (the backend rate-limits
 * real checks to one per 10s per store), so the seller can add the record in
 * another tab and just come back.
 */
export function DomainTab({ merchantId }: { merchantId?: string }) {
  const { t } = useI18n();
  const me = useDashboardUser();
  const isStaff = (me?.permissions ?? []).includes("landing-pages.viewAll");
  const [info, setInfo] = React.useState<StoreDomainInfo | null>(null);
  const [host, setHost] = React.useState("");
  const [busy, setBusy] = React.useState<"connect" | "check" | null>(null);
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    fetchStoreDomain(merchantId)
      .then((d) => alive && setInfo(d))
      .catch((e) => alive && setError(friendlyMessage(e).message));
    return () => {
      alive = false;
    };
  }, [merchantId]);

  const pending = info?.domain?.status === "pending";
  React.useEffect(() => {
    if (!pending) return;
    let n = 0;
    const id = window.setInterval(() => {
      if (++n > 20 || document.hidden) return;
      checkStoreDomain(merchantId).then(setInfo).catch(() => undefined);
    }, 30_000);
    return () => window.clearInterval(id);
  }, [pending, merchantId]);

  const connect = async () => {
    setBusy("connect");
    setError(null);
    try {
      setInfo(await connectStoreDomain(host.trim(), merchantId));
      setHost("");
    } catch (e) {
      setError(friendlyMessage(e).message);
    } finally {
      setBusy(null);
    }
  };
  const check = async () => {
    setBusy("check");
    try {
      const next = await checkStoreDomain(merchantId);
      setInfo(next);
      // Always say what the check found — a still-pending result redraws the
      // same card, which reads as "the button did nothing".
      if (next.domain?.status === "active") notify.success(t("hub.domain.liveToast"));
      else notify(next.domain?.lastError || t("hub.domain.stillPending"), "warning");
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(null);
    }
  };

  if (!info) {
    return error ? (
      <Panel>
        <p className="text-sm text-danger">{error}</p>
      </Panel>
    ) : (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }

  if (!info.enabled) {
    return (
      <Panel title={t("hub.domain.title")}>
        <p className="text-sm text-[var(--text-muted)]">{t("hub.domain.soon")}</p>
      </Panel>
    );
  }

  const d = info.domain;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title={t("hub.domain.freeTitle")} hint={t("hub.domain.freeHint")}>
        {info.subdomainUrl ? <UrlRow url={info.subdomainUrl} /> : null}
        {info.homeUrl && info.homeUrl !== info.subdomainUrl ? (
          <p className="mt-2 text-xs text-[var(--text-muted)]">{t("hub.domain.redirects")}</p>
        ) : null}
      </Panel>

      <Panel title={t("hub.domain.ownTitle")} hint={t("hub.domain.ownHint")}>
        {!d ? (
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-start"
            onSubmit={(e) => {
              e.preventDefault();
              if (host.trim()) void connect();
            }}
          >
            <div className="flex-1">
              <Input
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="shop.yourbrand.com"
                dir="ltr"
                autoComplete="off"
                spellCheck={false}
                maxLength={253}
                error={error ?? undefined}
                hint={error ? undefined : t("hub.domain.inputHint")}
                aria-label={t("hub.domain.ownTitle")}
              />
            </div>
            <Button type="submit" loading={busy === "connect"} disabled={!host.trim()}>
              <Globe className="h-4 w-4" /> {t("hub.domain.connect")}
            </Button>
          </form>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={d.status} />
              <span className="font-mono text-sm" dir="ltr">
                {d.hostname}
              </span>
              {d.status === "active" ? (
                <a
                  href={`https://${d.hostname}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-primary-600 hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> {t("hub.domain.open")}
                </a>
              ) : null}
            </div>
            {d.checkedAt ? (
              <p className="text-xs text-[var(--text-muted)]">
                {t("hub.domain.lastChecked")}{" "}
                <time dateTime={d.checkedAt}>{new Date(d.checkedAt).toLocaleTimeString()}</time>
              </p>
            ) : null}

            {d.status !== "active" ? (
              <>
                <p className="text-sm">{t("hub.domain.step")}</p>
                <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
                  <table className="w-full text-sm" dir="ltr">
                    <thead className="bg-[var(--surface-muted)] text-xs text-[var(--text-muted)]">
                      <tr>
                        <th className="px-3 py-2 text-start font-medium">{t("hub.domain.type")}</th>
                        <th className="px-3 py-2 text-start font-medium">{t("hub.domain.name")}</th>
                        <th className="px-3 py-2 text-start font-medium">{t("hub.domain.value")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {/* 103 — ownership proof first: nothing is served or
                          certified for this host until the TXT record is live. */}
                      {!d.verifiedAt ? (
                        <tr className="border-b border-[var(--border)]">
                          <td className="px-3 py-2 font-mono">TXT</td>
                          <td className="px-3 py-2">
                            <CopyText text={d.recordName === "@" ? "_yallahsell-verify" : `_yallahsell-verify.${d.recordName}`} />
                          </td>
                          <td className="px-3 py-2">
                            <CopyText text={d.txtValue} />
                          </td>
                        </tr>
                      ) : null}
                      <tr>
                        <td className="px-3 py-2 font-mono">CNAME</td>
                        <td className="px-3 py-2">
                          <CopyText text={d.recordName} />
                        </td>
                        <td className="px-3 py-2">
                          <CopyText text={info.cnameTarget ?? ""} />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <ul className="list-disc space-y-1 ps-5 text-xs text-[var(--text-muted)]">
                  {!d.verifiedAt ? <li>{t("hub.domain.txtNote")}</li> : null}
                  {d.apex ? <li>{t("hub.domain.apexNote")}</li> : null}
                  <li>{t("hub.domain.cfNote")}</li>
                  <li>{t("hub.domain.waitNote")}</li>
                </ul>
                {/* 104 — the storefront security check only runs on hostnames
                    listed on the Cloudflare Turnstile widget; staff add each
                    merchant domain there by hand. */}
                {isStaff ? (
                  <p className="rounded-[var(--radius-md)] border border-warning/40 bg-warning/10 px-3 py-2 text-xs" dir="auto">
                    {t("hub.domain.turnstile").replace("{host}", d.hostname)}
                  </p>
                ) : null}
                {d.lastError ? (
                  <p className="rounded-[var(--radius-md)] bg-[var(--surface-muted)] px-3 py-2 text-xs" dir="auto">
                    {d.lastError}
                  </p>
                ) : null}
              </>
            ) : (
              <p className="text-sm text-[var(--text-muted)]">{t("hub.domain.liveHint")}</p>
            )}

            <div className="flex flex-wrap gap-2">
              {d.status !== "active" ? (
                <Button size="sm" onClick={() => void check()} loading={busy === "check"}>
                  <RefreshCw className="h-4 w-4" /> {t("hub.domain.check")}
                </Button>
              ) : null}
              <Button size="sm" variant="outline" onClick={() => setConfirmRemove(true)}>
                <Trash2 className="h-4 w-4" /> {t("hub.domain.remove")}
              </Button>
            </div>
          </div>
        )}
      </Panel>

      <ConfirmDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        onConfirm={async () => {
          try {
            setInfo(await removeStoreDomain(merchantId));
          } catch (e) {
            notify.error(friendlyMessage(e).message);
          }
        }}
        title={t("hub.domain.removeTitle")}
        body={t("hub.domain.removeBody")}
        confirmLabel={t("hub.domain.remove")}
        t={t}
      />
    </div>
  );
}

function StatusBadge({ status }: { status: "pending" | "active" | "failed" }) {
  const { t } = useI18n();
  const map = {
    active: { icon: CheckCircle2, cls: "bg-success/10 text-success", label: t("hub.domain.status.active") },
    pending: { icon: Clock, cls: "bg-warning/15 text-[var(--text)]", label: t("hub.domain.status.pending") },
    failed: { icon: XCircle, cls: "bg-danger/10 text-danger", label: t("hub.domain.status.failed") },
  }[status];
  const Icon = map.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${map.cls}`}>
      <Icon className="h-3.5 w-3.5" /> {map.label}
    </span>
  );
}

function CopyText({ text }: { text: string }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      className="inline-flex max-w-full items-center gap-1.5 font-mono hover:text-primary-600"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => notify.success(t("hub.domain.copied")));
      }}
      title={t("hub.domain.copy")}
    >
      <span className="truncate">{text}</span>
      <Copy className="h-3.5 w-3.5 shrink-0" />
    </button>
  );
}

function UrlRow({ url }: { url: string }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2">
      <span className="min-w-0 flex-1 truncate font-mono text-sm" dir="ltr">
        {url.replace(/^https?:\/\//, "")}
      </span>
      <button
        type="button"
        className="text-[var(--text-muted)] hover:text-[var(--text)]"
        onClick={() => void navigator.clipboard.writeText(url).then(() => notify.success(t("hub.domain.copied")))}
        aria-label={t("hub.domain.copy")}
      >
        <Copy className="h-4 w-4" />
      </button>
      <a href={url} target="_blank" rel="noopener noreferrer" className="text-[var(--text-muted)] hover:text-[var(--text)]" aria-label={t("hub.domain.open")}>
        <ExternalLink className="h-4 w-4" />
      </a>
    </div>
  );
}
