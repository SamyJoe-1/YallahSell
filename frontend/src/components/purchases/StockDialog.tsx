"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { CountryFlag } from "@/lib/flag";
import { confirmPurchaseStock, fetchStockPreview, type PurchaseSkip, type PurchaseStockRow } from "@/lib/api/purchases";
import { Icon } from "@/components/shell/icons";
import { Pill } from "@/components/table/cells";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Cover, EmptyNote, LoadingRows, useRun } from "./ui";

/**
 * The confirm that raises stock, for one order or many. One row per SKU and
 * order, and everything that arrived goes in. What the row
 * promises (`40 -> 130`) is a picture: the server adds to the stock of that moment.
 */
export function StockDialog({ open, ...rest }: { open: boolean; orderIds: string[]; onClose: () => void; onDone: (ids: string[]) => void }) {
  // Mounted per opening, so no number survives from the last one.
  return open && rest.orderIds.length > 0 ? <StockConfirm key={rest.orderIds.join()} {...rest} /> : null;
}

function StockConfirm({ orderIds, onClose, onDone }: { orderIds: string[]; onClose: () => void; onDone: (ids: string[]) => void }) {
  const { t } = useI18n();
  const [data, setData] = React.useState<{ rows: PurchaseStockRow[]; skipped: PurchaseSkip[] } | null>(null);
  const { busy, run } = useRun();
  const key = orderIds.join(",");

  const load = React.useCallback(
    () =>
      fetchStockPreview(key.split(","))
        .then(setData)
        .catch((e: unknown) => {
          setData({ rows: [], skipped: [] });
          notify.error(friendlyMessage(e).message);
        }),
    [key],
  );

  React.useEffect(() => {
    void load();
  }, [load]);

  // Two rows of one SKU: the second starts where the first ends.
  const rows = React.useMemo(() => {
    const at = new Map<string, number>();
    return (data?.rows ?? []).map((r) => {
      const from = at.get(r.skuId) ?? r.currentStock;
      at.set(r.skuId, from + r.pending);
      return { ...r, from, to: from + r.pending };
    });
  }, [data]);

  const confirm = (): void => {
    void run(async () => {
      let ids: string[];
      try {
        ids = await confirmPurchaseStock(rows.map((r) => ({ itemId: r.itemId, pendingSeen: r.pending })));
      } catch (e) {
        // Somebody else moved it: show the numbers as they are now.
        await load();
        throw e;
      }
      notify.success(t("pur.stockDone"));
      onDone(ids);
      onClose();
    });
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="lg"
      title={t("pur.finish")}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button variant="success" loading={busy} disabled={rows.length === 0} onClick={confirm}>
            {t("common.confirm")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {data && data.skipped.length > 0 && (
          <Alert tone="warning">
            {data.skipped.map((s) => (
              <span key={s.id} className="block">
                <b>{s.ref}</b> {s.reason}
              </span>
            ))}
          </Alert>
        )}
        {data === null ? (
          <LoadingRows />
        ) : rows.length === 0 ? (
          <EmptyNote>{t("pur.nothingToAdd")}</EmptyNote>
        ) : (
          <ul className="flex max-h-[58vh] flex-col gap-2 cs-scroll-thin overflow-y-auto">
            {rows.map((r) => (
              <li key={r.itemId} className="rounded-[var(--radius-md)] border border-[var(--border)] p-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                  <Cover src={r.productImage} alt={r.productName} size={40} />
                  <div className="min-w-40 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                      <CountryFlag code={r.skuCountry} size={14} />
                      {r.skuCode}
                      {r.skuVariant && <span className="font-normal text-[var(--text-muted)]">{r.skuVariant}</span>}
                      <Pill tone="info">{r.orderRef}</Pill>
                    </p>
                    <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                      {t(`pur.kind.${r.skuKind}`)}
                      {r.skuOwner ? `, ${r.skuOwner}` : ""}. {t("pur.received")} <b className="tabular-nums">{r.receivedQty} / {r.qty}</b>
                    </p>
                  </div>
                  <span className="flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)]">
                    {t("pur.add")}
                    <b className="text-sm tabular-nums text-[var(--text)]">{r.pending}</b>
                  </span>
                  <span dir="ltr" className="inline-flex min-w-28 items-center justify-end gap-2 text-sm font-semibold tabular-nums" aria-label={`${t("pur.stock")} ${r.from} ${r.to}`}>
                    <span className="text-[var(--text-muted)]">{r.from}</span>
                    <Icon name="chevronEnd" size={14} />
                    <span className="text-success">{r.to}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
