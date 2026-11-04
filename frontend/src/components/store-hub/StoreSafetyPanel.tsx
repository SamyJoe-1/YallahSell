"use client";

import * as React from "react";
import { Check, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { Pill } from "@/components/table/cells";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  closeStoreAbuseReport,
  fetchStoreAbuseReports,
  type StoreAbuseReport,
} from "@/lib/api/landing";
import { Panel } from "./hub-ui";
import { BlockedPhonesPanel } from "./BlockedPhonesPanel";
import { AbuseBlocksPanel } from "./AbuseBlocksPanel";

/**
 * 103 — staff trust & safety under the Stores table: the open public abuse
 * reports (triage: open the store, close the report, disable the store from
 * the table) and the platform-wide phone blocklist. Reviewers only
 * (`landing-pages.review`) — the API enforces it; this just hides the UI.
 */
export function StoreSafetyPanel() {
  const { t } = useI18n();
  const me = useDashboardUser();
  const mayReview = (me?.permissions ?? []).includes("landing-pages.review");
  const [rows, setRows] = React.useState<StoreAbuseReport[] | null>(null);

  const load = React.useCallback(() => {
    if (!mayReview) return;
    fetchStoreAbuseReports({ status: "open" })
      .then((r) => setRows(r.rows))
      .catch((e) => {
        setRows([]);
        notify.error(friendlyMessage(e).message);
      });
  }, [mayReview]);
  React.useEffect(load, [load]);

  if (!mayReview) return null;

  const close = async (id: string) => {
    try {
      await closeStoreAbuseReport(id);
      setRows((r) => (r ?? []).filter((x) => x.id !== id));
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    }
  };

  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      <Panel title={t("hub.report.title")} hint={t("hub.report.hint")}>
        {rows === null ? (
          <div className="py-6 text-center">
            <Spinner />
          </div>
        ) : rows.length === 0 ? (
          <p className="py-4 text-sm text-[var(--text-muted)]">{t("hub.report.empty")}</p>
        ) : (
          <ul className="divide-y divide-[var(--border)] text-sm">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <Pill tone="danger">{r.reason}</Pill>
                    <span className="truncate font-medium">{r.storeName}</span>
                    <span className="truncate text-xs text-[var(--text-muted)]">/s/{r.storeSlug}</span>
                  </span>
                  <span className="flex shrink-0 gap-1">
                    <Button size="sm" variant="ghost" onClick={() => window.open(`/stores/${r.merchantId}`, "_self")} aria-label={t("act.view")}>
                      <ExternalLink className="size-4" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void close(r.id)} aria-label={t("hub.report.close")}>
                      <Check className="size-4" />
                    </Button>
                  </span>
                </div>
                {r.details ? (
                  <p className="text-xs text-[var(--text-body)]" dir="auto">
                    {r.details}
                  </p>
                ) : null}
                <p className="text-xs text-[var(--text-muted)]">
                  <time dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleString()}</time>
                  {r.contact ? <span dir="ltr"> · {r.contact}</span> : null}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <BlockedPhonesPanel platform />
      <div className="lg:col-span-2">
        <AbuseBlocksPanel all />
      </div>
    </div>
  );
}
