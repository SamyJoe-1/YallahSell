"use client";

import * as React from "react";
import { Unlock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { Pill } from "@/components/table/cells";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchAbuseBlocks, liftAbuseBlock, type AbuseBlock } from "@/lib/api/landing";
import { Panel } from "./hub-ui";

/**
 * 104 — blocks the abuse engine placed automatically (phone / device hard
 * blocks; IP / fingerprint "challenge only" flags). Merchant: his store's.
 * Staff: one store's, or `all` for the whole platform. Lifting keeps the
 * strike count, so a reoffender still escalates.
 */
export function AbuseBlocksPanel({ merchantId, all = false }: { merchantId?: string; all?: boolean }) {
  const { t } = useI18n();
  const [rows, setRows] = React.useState<AbuseBlock[] | null>(null);

  const load = React.useCallback(() => {
    fetchAbuseBlocks({ merchantId, all })
      .then((r) => setRows(r.rows))
      .catch((e) => {
        setRows([]);
        notify.error(friendlyMessage(e).message);
      });
  }, [merchantId, all]);
  React.useEffect(load, [load]);

  const lift = async (id: string) => {
    try {
      await liftAbuseBlock(id);
      setRows((r) => (r ?? []).filter((x) => x.id !== id));
      notify.success(t("hub.abuse.lifted"));
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    }
  };

  const kind = (k: AbuseBlock["kind"]) =>
    k === "phone" ? t("hub.abuse.kindPhone") : k === "device" ? t("hub.abuse.kindDevice") : k === "ip" ? "IP" : t("hub.abuse.kindFp");
  const shown = (b: AbuseBlock) =>
    b.kind === "phone" ? `+${b.value}` : b.kind === "ip" ? b.value : `${b.value.slice(0, 8)}…`;

  return (
    <Panel title={all ? t("hub.abuse.platformTitle") : t("hub.abuse.title")} hint={t("hub.abuse.hint")}>
      {rows === null ? (
        <div className="py-6 text-center">
          <Spinner />
        </div>
      ) : rows.length === 0 ? (
        <p className="py-4 text-sm text-[var(--text-muted)]">{t("hub.abuse.empty")}</p>
      ) : (
        <ul className="divide-y divide-[var(--border)] text-sm">
          {rows.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-2 py-2">
              <Pill tone={b.mode === "block" ? "danger" : "warning"}>
                {b.mode === "block" ? t("hub.abuse.blocked") : t("hub.abuse.challenge")}
              </Pill>
              <span className="text-xs text-[var(--text-muted)]">{kind(b.kind)}</span>
              <span className="font-mono" dir="ltr">
                {shown(b)}
              </span>
              <span className="text-xs text-[var(--text-muted)]">
                {b.reason === "phone_daily" ? t("hub.abuse.rulePhone") : t("hub.abuse.ruleBurst")} · {t("hub.abuse.strike")}{" "}
                {b.strike}
              </span>
              <span className="ms-auto text-xs" dir="ltr">
                {b.until ? new Date(b.until).toLocaleString() : t("hub.abuse.permanent")}
              </span>
              <Button size="sm" variant="ghost" onClick={() => void lift(b.id)} aria-label={t("hub.abuse.lift")}>
                <Unlock className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
