"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { friendlyMessage } from "@/lib/useResource";
import { notify } from "@/lib/notify";
import { fetchPurchaseOffers, fetchPurchasePrices, savePurchasePricing } from "@/lib/api/purchases";
import { TrashIcon } from "@/components/table/cells";
import { Icon } from "@/components/shell/icons";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { DEFAULT_CURRENCY, LoadingRows, MoneyInput, SquareButton, cleanAmount, isPrice, useCan, usePurchaseOptions, useRun } from "./ui";

interface Line {
  key: string;
  id?: number;
  supplierId: number | null;
  supplierName: string | null;
  buying: string;
  buyingCurrency: string;
  selling: string;
  sellingCurrency: string;
}
/** From `qty` pieces up, one piece sells for `price`. */
interface Offer {
  key: string;
  id?: number;
  qty: string;
  price: string;
  currency: string;
}
interface Pricing {
  /** The selling price without a condition: for any supplier, no buying side. */
  normal: Line;
  offers: Offer[];
  lines: Line[];
}

let keys = 0;
const newKey = (): string => `n${(keys += 1)}`;
const plain = (v: string | null): string => (v ? String(Number(v)) : "");
const newLine = (like?: Line): Line => ({
  key: newKey(),
  supplierId: null,
  supplierName: null,
  buying: "",
  buyingCurrency: like?.buyingCurrency ?? DEFAULT_CURRENCY,
  selling: "",
  sellingCurrency: like?.sellingCurrency ?? DEFAULT_CURRENCY,
});

async function loadPricing(productId: number): Promise<Pricing> {
  const [prices, offers] = await Promise.all([fetchPurchasePrices(productId), fetchPurchaseOffers(productId)]);
  const lines = prices
    .filter((p) => p.buying || p.selling)
    .map((p): Line => ({ ...p, key: `p${p.id}`, buying: plain(p.buying), selling: plain(p.selling) }));
  const normal = lines.find((l) => l.supplierId === null && l.selling && !l.buying);
  return {
    normal: normal ?? newLine(),
    offers: offers.map((o) => ({ key: `o${o.id}`, id: o.id, qty: String(o.minQty), price: plain(o.selling), currency: o.sellingCurrency })),
    lines: lines.filter((l) => l !== normal),
  };
}

/**
 * Prices of one product. Selling is the same whoever the supplier is: a normal
 * price and its quantity offers. Buying has one line per price, and a supplier
 * can have many. Nothing is stored before Save, which stores all of it.
 */
export function PricingDialog({
  product,
  open,
  onClose,
  onChanged,
}: {
  product: { id: number; title: string } | null;
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  return (
    <Modal open={open} onClose={onClose} title={t("pur.pricing")} description={product?.title} size="lg" compact>
      {open && product && (
        <PricingForm
          key={product.id}
          productId={product.id}
          onSaved={() => {
            onChanged();
            onClose();
          }}
        />
      )}
    </Modal>
  );
}

const ROW = "grid grid-cols-[minmax(0,5fr)_minmax(0,6fr)_38px] items-center gap-2";

function PricingForm({ productId, onSaved }: { productId: number; onSaved: () => void }) {
  const { t } = useI18n();
  const costs = useCan()("purchases.costs.view");
  const { suppliers, currencies } = usePurchaseOptions();
  const { busy, run } = useRun();
  const [saved, setSaved] = React.useState<Pricing | null>(null);
  const [form, setForm] = React.useState<Pricing | null>(null);
  const [tried, setTried] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    loadPricing(productId)
      .then((p) => {
        if (!alive) return;
        setSaved(p);
        setForm(p);
      })
      .catch((e: unknown) => alive && notify.error(friendlyMessage(e).message));
    return () => {
      alive = false;
    };
  }, [productId]);

  if (!form || !saved) return <LoadingRows rows={3} />;
  const { normal, offers, lines } = form;

  const setNormal = (over: Partial<Line>): void => setForm({ ...form, normal: { ...normal, ...over } });
  const setOffer = (key: string, over: Partial<Offer>): void => setForm({ ...form, offers: offers.map((o) => (o.key === key ? { ...o, ...over } : o)) });
  const setLine = (key: string, over: Partial<Line>): void => setForm({ ...form, lines: lines.map((l) => (l.key === key ? { ...l, ...over } : l)) });

  // A row added and never typed in is left out; a saved row cannot be emptied, only deleted.
  const usedOffers = offers.filter((o) => o.id || o.qty || o.price);
  const usedLines = lines.filter((l) => l.id || l.buying || l.selling);
  const badQty = (o: Offer): boolean => Number(o.qty) < 2;
  const twice = (o: Offer): boolean => usedOffers.some((x) => x.key !== o.key && Number(x.qty) === Number(o.qty));
  const badAmount = (v: string): boolean => v !== "" && !isPrice(v);
  // Someone who may not see the costs cannot fill the buying side either.
  const empty = (l: Line): boolean => !l.buying && !l.selling && (costs || !l.id);

  const save = (): void => {
    setTried(true);
    const problem = usedOffers.some(badQty)
      ? "pur.offerQty"
      : usedOffers.some(twice)
        ? "pur.sameQty"
        : usedOffers.some((o) => !isPrice(o.price)) || [normal, ...usedLines].some((l) => badAmount(l.buying) || badAmount(l.selling)) || usedLines.some(empty)
          ? "pur.range"
          : null;
    if (problem) {
      notify.error(t(problem));
      return;
    }
    const savedLines = [saved.normal, ...saved.lines];
    // Emptying the normal price removes it.
    const kept = [...(normal.selling ? [normal] : []), ...usedLines];
    const gone = <T extends { id?: number }>(before: T[], now: T[]): number[] => before.flatMap((b) => (b.id && !now.some((n) => n.id === b.id) ? [b.id] : []));
    void run(async () => {
      // Rows nobody touched are the same objects as when they were loaded.
      await savePurchasePricing({
        productId,
        prices: kept
          .filter((l) => !savedLines.includes(l))
          .map((l) => ({ id: l.id, supplierId: l.supplierId, buying: l.buying || null, buyingCurrency: l.buyingCurrency, selling: l.selling || null, sellingCurrency: l.sellingCurrency })),
        removedPrices: gone(savedLines, kept),
        offers: usedOffers.filter((o) => !saved.offers.includes(o)).map((o) => ({ id: o.id, minQty: Number(o.qty), selling: o.price, sellingCurrency: o.currency })),
        removedOffers: gone(saved.offers, usedOffers),
      });
      notify.success(t("pur.saved"));
      onSaved();
    });
  };

  const supplierOptions = [{ value: "", label: t("pur.anySupplier") }, ...suppliers.map((s) => ({ value: String(s.id), label: s.name }))];
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="flex flex-col gap-4 p-1 sm:p-2"
    >
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-success">{t("pur.selling")}</h3>
        <div className={ROW}>
          <span className="text-sm font-medium">{t("pur.normalPrice")}</span>
          <MoneyInput
            label={t("pur.normalPrice")}
            value={normal.selling}
            onChange={(selling) => setNormal({ selling })}
            currency={normal.sellingCurrency}
            onCurrency={(sellingCurrency) => setNormal({ sellingCurrency })}
            currencies={currencies}
            invalid={tried && badAmount(normal.selling)}
            className="h-[38px]"
          />
        </div>
        {offers.map((o) => {
          const used = tried && usedOffers.includes(o);
          const high = o.currency === normal.sellingCurrency && Number(normal.selling) > 0 && Number(o.price) > Number(normal.selling);
          const qtyWrong = used && (badQty(o) || twice(o));
          return (
            <div key={o.key} className={ROW}>
              <label className={cn("flex h-[38px] min-w-0 items-center gap-2 rounded-[var(--radius-md)] border bg-[var(--surface)] px-2.5 text-sm focus-within:border-primary-500", qtyWrong ? "border-danger" : "border-[var(--border)]")}>
                <span className="shrink-0 text-xs font-semibold text-[var(--text-muted)]">{t("pur.qty")}</span>
                <input
                  inputMode="numeric"
                  aria-invalid={qtyWrong || undefined}
                  value={o.qty}
                  onChange={(e) => setOffer(o.key, { qty: cleanAmount(e.target.value).split(".")[0].slice(0, 6) })}
                  className="h-full w-full min-w-0 bg-transparent tabular-nums outline-none"
                />
              </label>
              <MoneyInput
                label={t("pur.selling")}
                value={o.price}
                onChange={(price) => setOffer(o.key, { price })}
                currency={o.currency}
                onCurrency={(currency) => setOffer(o.key, { currency })}
                currencies={currencies}
                invalid={used && !isPrice(o.price)}
                className="h-[38px]"
              />
              <RemoveButton onClick={() => setForm({ ...form, offers: offers.filter((x) => x !== o) })} />
              {high && <p className="col-span-3 -mt-1 text-xs font-medium text-warning">{t("pur.offerHigh")}</p>}
            </div>
          );
        })}
        <AddButton onClick={() => setForm({ ...form, offers: [...offers, { key: newKey(), qty: "", price: "", currency: offers.at(-1)?.currency ?? normal.sellingCurrency }] })}>{t("pur.addOffer")}</AddButton>
      </section>

      {(costs || lines.length > 0) && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-warning">{t("pur.buying")}</h3>
          {lines.map((l) => {
            const wrong = tried && usedLines.includes(l) && empty(l);
            // Selling has its own part; an older line keeps showing the one it has.
            const old = saved.lines.some((x) => x.key === l.key && x.selling);
            return (
              <div key={l.key} className={ROW}>
                <Select
                  aria-label={t("pur.supplier")}
                  options={supplierOptions}
                  value={supplierOptions.find((o) => o.value === String(l.supplierId ?? "")) ?? { value: String(l.supplierId), label: l.supplierName ?? `#${l.supplierId}` }}
                  onChange={(o) => {
                    const s = suppliers.find((x) => String(x.id) === o?.value);
                    // A new line follows its supplier's currency until something is typed.
                    const cur = s && !l.buying && !l.selling ? { buyingCurrency: s.currencyCode, sellingCurrency: s.currencyCode } : {};
                    setLine(l.key, { supplierId: s?.id ?? null, ...cur });
                  }}
                />
                {costs ? (
                  <MoneyInput
                    label={t("pur.buying")}
                    value={l.buying}
                    onChange={(buying) => setLine(l.key, { buying })}
                    currency={l.buyingCurrency}
                    onCurrency={(buyingCurrency) => setLine(l.key, { buyingCurrency })}
                    currencies={currencies}
                    invalid={wrong || (tried && badAmount(l.buying))}
                    className="h-[38px]"
                  />
                ) : (
                  <span />
                )}
                <RemoveButton onClick={() => setForm({ ...form, lines: lines.filter((x) => x !== l) })} />
                {old && (
                  <>
                    <span className="text-end text-xs font-semibold text-success">{t("pur.selling")}</span>
                    <MoneyInput
                      label={t("pur.selling")}
                      value={l.selling}
                      onChange={(selling) => setLine(l.key, { selling })}
                      currency={l.sellingCurrency}
                      onCurrency={(sellingCurrency) => setLine(l.key, { sellingCurrency })}
                      currencies={currencies}
                      invalid={wrong || (tried && badAmount(l.selling))}
                      className="h-[38px]"
                    />
                  </>
                )}
              </div>
            );
          })}
          {costs && <AddButton onClick={() => setForm({ ...form, lines: [...lines, newLine(lines.at(-1))] })}>{t("pur.addPrice")}</AddButton>}
        </section>
      )}

      <Button type="submit" fullWidth loading={busy}>
        {t("common.save")}
      </Button>
    </form>
  );
}

function RemoveButton({ onClick }: { onClick: () => void }) {
  const { t } = useI18n();
  return (
    <SquareButton className="h-[38px] w-[38px]" tone="danger" label={t("act.delete")} onClick={onClick}>
      <TrashIcon />
    </SquareButton>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" size="sm" variant="outline" fullWidth onClick={onClick}>
      <Icon name="x" size={14} className="rotate-45" />
      {children}
    </Button>
  );
}
