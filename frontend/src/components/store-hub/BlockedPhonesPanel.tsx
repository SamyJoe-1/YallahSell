"use client";

import * as React from "react";
import { Ban, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Modal";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { blockPhone, fetchBlockedPhones, unblockPhone, type BlockedPhone } from "@/lib/api/landing";
import { Panel } from "./hub-ui";

/**
 * 103 — numbers this store (or, `platform`, every store) refuses COD orders
 * from. The API normalises to digits with country code and checks the list
 * inside the order mutation; the customer is only told the order could not be
 * placed.
 */
export function BlockedPhonesPanel({ merchantId, platform = false }: { merchantId?: string; platform?: boolean }) {
  const { t } = useI18n();
  const [rows, setRows] = React.useState<BlockedPhone[] | null>(null);
  const [code, setCode] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(() => {
    fetchBlockedPhones({ merchantId, platform })
      .then((r) => setRows(r.rows))
      .catch((e) => {
        setRows([]);
        notify.error(friendlyMessage(e).message);
      });
  }, [merchantId, platform]);
  React.useEffect(load, [load]);

  const add = async () => {
    setBusy(true);
    try {
      await blockPhone({ merchantId, platform, phoneCode: code, phone, reason: reason || undefined });
      setPhone("");
      setReason("");
      notify.success(t("hub.block.added"));
      load();
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await unblockPhone(id);
      setRows((r) => (r ?? []).filter((x) => x.id !== id));
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    }
  };

  const digits = (s: string) => s.replace(/\D/g, "");
  const canAdd = digits(code).length >= 1 && digits(phone).length >= 6;

  return (
    <Panel title={platform ? t("hub.block.platformTitle") : t("hub.block.title")} hint={t("hub.block.hint")}>
      <div className="grid gap-2 sm:grid-cols-[6rem_1fr_1fr_auto]" dir="ltr">
        <Input
          value={code}
          onChange={(e) => setCode(digits(e.target.value).slice(0, 4))}
          placeholder="20"
          inputMode="numeric"
          aria-label={t("hub.block.code")}
        />
        <Input
          value={phone}
          onChange={(e) => setPhone(digits(e.target.value).slice(0, 15))}
          placeholder="1001234567"
          inputMode="numeric"
          aria-label={t("hub.block.phone")}
        />
        <Input
          value={reason}
          onChange={(e) => setReason(e.target.value.slice(0, 200))}
          placeholder={t("hub.block.reason")}
          dir="auto"
        />
        <Button size="sm" loading={busy} disabled={!canAdd} onClick={() => void add()}>
          <Ban className="size-4" /> {t("hub.block.add")}
        </Button>
      </div>
      {rows === null ? (
        <div className="py-6 text-center">
          <Spinner />
        </div>
      ) : rows.length === 0 ? (
        <p className="py-4 text-sm text-[var(--text-muted)]">{t("hub.block.empty")}</p>
      ) : (
        <ul className="mt-3 divide-y divide-[var(--border)] text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2">
              <span className="font-mono" dir="ltr">
                +{r.phone}
              </span>
              <span className="min-w-0 flex-1 truncate text-[var(--text-muted)]" dir="auto">
                {r.reason ?? ""}
              </span>
              <Button size="sm" variant="ghost" onClick={() => void remove(r.id)} aria-label={t("hub.block.remove")}>
                <Trash2 className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
