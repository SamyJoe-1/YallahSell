"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { fetchSupplierProducts, type PurchaseSupplierProduct } from "@/lib/api/purchases";
import { Icon } from "@/components/shell/icons";
import { Pill } from "@/components/table/cells";
import { Modal } from "@/components/ui/Modal";
import { Cover, EmptyNote, LoadingRows, Name, fromQty, money } from "./ui";

/** Products priced for this supplier or for any supplier; a click opens the prices. */
export function SupplierProductsDialog({
  supplier,
  open,
  onClose,
}: {
  supplier: { id: number; name: string };
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [query, setQuery] = React.useState("");
  const [rows, setRows] = React.useState<PurchaseSupplierProduct[] | null>(null);
  const [picked, setPicked] = React.useState<PurchaseSupplierProduct | null>(null);

  React.useEffect(() => {
    if (!open) return;
    let alive = true;
    const timer = window.setTimeout(
      () => {
        fetchSupplierProducts(supplier.id, query.trim())
          .then((r) => alive && setRows(r))
          .catch(() => alive && setRows([]));
      },
      query ? 250 : 0,
    );
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [open, supplier.id, query]);

  return (
    <>
      <Modal open={open && !picked} onClose={onClose} title={t("pur.pricedProducts")} description={supplier.name} size="md">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("pur.search")}
          aria-label={t("pur.search")}
          className="mb-3 h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm outline-none focus:border-primary-500"
        />
        {rows === null ? (
          <LoadingRows />
        ) : rows.length === 0 ? (
          <EmptyNote>{t("pur.noPrices")}</EmptyNote>
        ) : (
          <ul className="flex max-h-[55vh] flex-col gap-1.5 cs-scroll-thin overflow-y-auto">
            {rows.map((p) => (
              <li key={p.productId} className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border)] p-2">
                <Cover src={p.thumbnail} alt={p.title} size={36} />
                <button type="button" onClick={() => setPicked(p)} className="flex min-w-0 flex-1 items-center gap-2 text-start">
                  <Name className="min-w-0 flex-1 text-sm font-medium">{p.title}</Name>
                  <Pill tone="info">{p.prices.length}</Pill>
                  <Icon name="chevronEnd" size={14} className="rtl:rotate-180" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>
      <Modal open={open && picked !== null} onClose={() => setPicked(null)} title={t("pur.pricing")} description={picked?.title} size="md">
        <ul className="flex flex-col gap-1.5">
          {[...(picked?.prices ?? [])].sort((a, b) => Number(a.supplierId === null) - Number(b.supplierId === null) || a.minQty - b.minQty).map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2.5 text-sm">
              <Name className="min-w-0 flex-1">{p.supplierName ?? t("pur.anySupplier")}</Name>
              {p.minQty > 1 && <Pill>{fromQty(p.minQty)}</Pill>}
              {p.buying && <Pill tone="warning">{t("pur.buying")} {money(p.buying, p.buyingCurrency)}</Pill>}
              {p.selling && <Pill tone="success">{t("pur.selling")} {money(p.selling, p.sellingCurrency)}</Pill>}
            </li>
          ))}
        </ul>
      </Modal>
    </>
  );
}
