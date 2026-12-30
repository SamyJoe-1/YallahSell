"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { createPurchaseOrder } from "@/lib/api/purchases";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { Button } from "@/components/ui/Button";
import { OrderInfoForm, emptyInfo, toInput } from "@/components/purchases/OrderInfoForm";
import { Cover, Name, PageHead, SquareButton, keepEnter, money, useCan, useRun } from "@/components/purchases/ui";
import { ItemDialog, type LineSeed } from "@/components/purchases/ItemDialog";
import { CountryFlag } from "@/lib/flag";
import { EditIcon, Pill, TrashIcon } from "@/components/table/cells";

export default function CreatePurchaseOrderPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const { busy, run } = useRun();
  const [info, setInfo] = React.useState(emptyInfo);
  const can = useCan();
  // Products picked before the order exists; they are saved together with it.
  const [lines, setLines] = React.useState<Array<LineSeed & { key: string }>>([]);
  const [dialog, setDialog] = React.useState<{ open: boolean; key: string | null }>({ open: false, key: null });
  const close = (): void => setDialog({ open: false, key: null });
  // One key per visit: a double click opens one order, not two.
  const [idemKey] = React.useState(() => crypto.randomUUID());
  return (
    <div className="mx-auto max-w-5xl">
      <PageHead title={t("pur.newOrder")} />
      <form
        noValidate
        onKeyDown={keepEnter}
        onSubmit={(e) => {
          e.preventDefault();
          if (info.codeDraft) return notify.error(t("pur.codeShort"));
          void run(async () => {
            const items = lines.map((l) => ({
              skuId: l.skuId,
              qty: l.qty,
              buying: l.buying ?? "",
              buyingCurrency: l.buyingCurrency,
              selling: l.selling,
              sellingCurrency: l.sellingCurrency,
              taxPercent: l.taxPercent ?? "0",
            }));
            const id = await createPurchaseOrder({ ...toInput(info), idemKey, items });
            router.push(`/order-purchases/orders/${id}`);
          });
        }}
        className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6"
      >
        <OrderInfoForm value={info} onChange={setInfo} />
        {can("purchases.costs.view") && (
          <section className="mt-5 rounded-[var(--radius-md)] border border-[var(--border)] p-3">
            <h2 className="mb-2 text-sm font-semibold">{t("pur.products")}</h2>
            {lines.length > 0 && (
              <ul className="mb-2 flex flex-col gap-2">
                {lines.map((l) => (
                  <li key={l.key} className="flex items-center gap-3 rounded-[var(--radius-md)] bg-[var(--surface-muted)] p-2">
                    <Cover src={l.productImage} alt={l.productName} size={40} />
                    <div className="min-w-0 flex-1">
                      <Name className="text-sm font-semibold">{l.productName}</Name>
                      <p className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                        <CountryFlag code={l.skuCountry} size={14} />
                        {l.skuCode}
                        <Pill>{t(`pur.kind.${l.skuKind}`)}</Pill>
                        <span className="tabular-nums">× {l.qty}</span>
                        <Pill tone="warning">{money(l.buying, l.buyingCurrency)}</Pill>
                        <Pill tone="success">{money(l.selling, l.sellingCurrency)}</Pill>
                      </p>
                    </div>
                    <SquareButton label={t("act.edit")} tone="primary" onClick={() => setDialog({ open: true, key: l.key })}>
                      <EditIcon />
                    </SquareButton>
                    <SquareButton label={t("common.remove")} tone="danger" onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))}>
                      <TrashIcon />
                    </SquareButton>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              onClick={() => setDialog({ open: true, key: null })}
              className="flex h-14 w-full items-center justify-center gap-2 rounded-[var(--radius-md)] border-2 border-dashed border-primary-500/50 text-sm font-semibold text-primary-600 transition-colors hover:bg-primary-500/10 dark:text-primary-300"
            >
              <span aria-hidden="true" className="text-2xl leading-none">+</span>
              {t("pur.addProduct")}
            </button>
          </section>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => router.push("/order-purchases/orders")}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" loading={busy}>
            {t("pur.create")}
          </Button>
        </div>
      </form>
      {/* Outside the form: the dialog has its own, and a submit must not reach this one. */}
      <ItemDialog
        open={dialog.open}
        item={lines.find((l) => l.key === dialog.key) ?? null}
        order={{ currencyCode: info.currencyCode, supplierId: info.supplierId, fromCountryId: info.fromCountryId }}
        onClose={close}
        onSave={async (line) => {
          const key = dialog.key ?? crypto.randomUUID();
          setLines((all) => (dialog.key ? all.map((x) => (x.key === key ? { ...line, key } : x)) : [...all, { ...line, key }]));
          close();
        }}
      />
    </div>
  );
}
