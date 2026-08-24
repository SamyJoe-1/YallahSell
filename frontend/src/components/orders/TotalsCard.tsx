"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/cn";
import { Card, CardButton } from "./ui";
import {
  formatMoney,
  setOrderFinalTotal,
  setOrderPrimaryTotal,
  type OrderDetail,
} from "@/lib/api/orders";

/**
 * Totals.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * SIX TILES, AND EACH ONE ANSWERS A DIFFERENT QUESTION
 * ═════════════════════════════════════════════════════════════════════════════
 *   Primary       what the marketer sold, and how many lines it is
 *   Up-sell       revenue the operation added on the same product
 *   Cross-sell    revenue added by attaching a different one
 *   Free gifts    what was given away — a COUNT, not money, because its value
 *                 to the customer is the item and its cost to us is finance's
 *                 problem, on the finance card, behind a permission
 *   Revenue lift  up-sell + cross-sell, and what percentage that is of primary.
 *                 The number the operation is actually measured on.
 *   Final price   what the customer hands the driver
 *
 * Colour is not decoration here. Six numbers in one grey grid are six numbers
 * nobody can pick out mid-call; a tinted tile per concept means an agent finds
 * "what do I collect?" by colour before reading a word.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * TWO EDITORS, TWO PERMISSIONS, TWO MEANINGS
 * ═════════════════════════════════════════════════════════════════════════════
 *   Primary      the marketer's DECLARED total. Moves his profit directly, so
 *                it is gated by `orders.primaryTotal.edit` and locked with the
 *                product lines.
 *   Final price  what is COLLECTED at the door. Gated separately, editable
 *                later (right up until the order closes), and it takes no part
 *                in settlement — an operator's rounding must never move a
 *                marketer's wallet. It can never be below the primary total;
 *                the database enforces that too.
 */

type Tile = {
  key: string;
  label: string;
  sub?: string;
  value: string;
  /** Rendered instead of a money value — used by the free-gift count. */
  unit?: string;
  skin: string;
  text: string;
  icon: React.ReactNode;
};

export function TotalsCard({
  order,
  onChanged,
}: {
  order: OrderDetail;
  onChanged: () => Promise<void> | void;
}) {
  const { t } = useI18n();
  const m = order.money;
  const cur = order.currencyCode;

  const [editing, setEditing] = React.useState<"primary" | "final" | null>(null);

  const count = (kind: string): number =>
    order.items.filter((i) => i.kind === kind).reduce((n, i) => n + i.qty, 0);

  const money = (v: string): string => formatMoney(v, "");

  const upSell = order.items
    .filter((i) => i.kind === "up_sell")
    .reduce((sum, i) => sum + Number(i.lineTotal), 0);
  const crossSell = order.items
    .filter((i) => i.kind === "cross_sell")
    .reduce((sum, i) => sum + Number(i.lineTotal), 0);

  // ▲ These two are the ONLY places this file touches Number(). Both are
  // display-only sub-totals of already-rounded line totals, never sent back and
  // never compared for equality — every authoritative figure on this card
  // (primary, lift, final) stays a string all the way from the API.
  const fixed = (n: number): string => n.toFixed(2);

  const tiles: Tile[] = [
    {
      key: "primary",
      label: t("orders.tile.primary"),
      sub: t("orders.tile.items", { n: count("primary") }),
      value: money(m.primaryTotal),
      skin: "bg-[var(--surface-muted)]",
      text: "text-[var(--text-strong)]",
      icon: <BoxIcon />,
    },
    {
      key: "up_sell",
      label: t("orders.tile.upSell"),
      sub: t("orders.tile.items", { n: count("up_sell") }),
      value: money(fixed(upSell)),
      skin: "bg-sky-50 dark:bg-sky-500/10",
      text: "text-sky-600 dark:text-sky-300",
      icon: <TrendIcon />,
    },
    {
      key: "cross_sell",
      label: t("orders.tile.crossSell"),
      sub: t("orders.tile.items", { n: count("cross_sell") }),
      value: money(fixed(crossSell)),
      skin: "bg-emerald-50 dark:bg-emerald-500/10",
      text: "text-emerald-700 dark:text-emerald-300",
      icon: <SwapIcon />,
    },
    {
      key: "free_gift",
      label: t("orders.tile.gifts"),
      value: String(count("free_gift")),
      unit: t("orders.tile.item"),
      skin: "bg-rose-50 dark:bg-rose-500/10",
      text: "text-rose-700 dark:text-rose-300",
      icon: <GiftIcon />,
    },
    {
      key: "lift",
      label: t("orders.tile.lift"),
      sub: `${m.liftPercent}%`,
      value: money(m.liftTotal),
      skin: "bg-violet-50 dark:bg-violet-500/10",
      text: "text-violet-700 dark:text-violet-300",
      icon: <PulseIcon />,
    },
    {
      key: "final",
      label: t("orders.tile.final"),
      value: money(m.payableTotal),
      skin: "bg-amber-50 dark:bg-amber-500/10",
      text: "text-amber-700 dark:text-amber-300",
      icon: <CashIcon />,
    },
  ];

  return (
    <>
      <Card
        title={t("orders.totals")}
        actions={
          <>
            {order.can.editPrimaryTotal && (
              <CardButton
                tone="muted"
                icon={<PenIcon />}
                onClick={() => setEditing("primary")}
              >
                {t("orders.tile.primary")}
              </CardButton>
            )}
            {order.can.editFinalTotal && (
              <CardButton
                tone="muted"
                icon={<PenIcon />}
                onClick={() => setEditing("final")}
              >
                {t("orders.tile.final")}
              </CardButton>
            )}
          </>
        }
      >
        {/* `h-full` + `auto-rows-fr` is the other half of the equal-height
            pairing: three equal rows that divide whatever height the card ends
            up with, so the tiles grow into the space instead of leaving it
            blank under the last one. */}
        <div className="grid h-full auto-rows-fr grid-cols-1 gap-2.5 sm:grid-cols-2">
          {tiles.map((tile) => (
            <div
              key={tile.key}
              className={cn(
                "relative flex flex-col justify-between overflow-hidden rounded-[var(--radius-lg)] p-3.5",
                tile.skin,
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className={cn("text-xs font-semibold", tile.text)}>
                    {tile.label}
                    {tile.sub && (
                      <span className="font-normal text-[var(--text-muted)]">
                        {" "}
                        • {tile.sub}
                      </span>
                    )}
                  </p>
                </div>
                {/* Watermark, not a badge: big, low-contrast, and never
                    competing with the number it decorates. */}
                <span className={cn("shrink-0 opacity-20", tile.text)}>
                  {tile.icon}
                </span>
              </div>
              <p className="mt-1 flex items-baseline gap-1.5">
                <span
                  className={cn(
                    "text-3xl font-extrabold tabular-nums leading-none",
                    tile.text,
                  )}
                >
                  {tile.value}
                </span>
                <span className={cn("text-sm font-bold", tile.text)}>
                  {tile.unit ?? cur}
                </span>
              </p>
            </div>
          ))}
        </div>

        {/* Only when an override exists. A permanent "no override" line is a
            row every reader has to dismiss on every order. */}
        {m.finalTotal !== null && (
          <p className="mt-2 text-[11px] text-[var(--text-muted)]">
            {t("orders.finalOverride", {
              grand: formatMoney(m.grandTotal, cur),
            })}
          </p>
        )}
      </Card>

      {editing && (
        <TotalDialog
          kind={editing}
          order={order}
          onClose={() => setEditing(null)}
          onSaved={onChanged}
        />
      )}
    </>
  );
}

function TotalDialog({
  kind,
  order,
  onClose,
  onSaved,
}: {
  kind: "primary" | "final";
  order: OrderDetail;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const { t } = useI18n();
  const [value, setValue] = React.useState(
    kind === "primary" ? order.money.primaryTotal : (order.money.finalTotal ?? ""),
  );
  const [busy, setBusy] = React.useState(false);

  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      if (kind === "primary") {
        await setOrderPrimaryTotal(order.id, value.trim());
      } else {
        // An empty box CLEARS the override rather than storing zero — "the
        // customer pays the order total" is a real answer and the only way back
        // from a mistaken override.
        await setOrderFinalTotal(order.id, value.trim() === "" ? null : value.trim());
      }
      notify.success(t("orders.totalUpdated"));
      await onSaved();
      onClose();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title={kind === "primary" ? t("orders.editPrimary") : t("orders.editFinal")}
      description={
        kind === "primary" ? t("orders.editPrimaryHint") : t("orders.editFinalHint")
      }
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            {t("common.save")}
          </Button>
        </div>
      }
    >
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
          {order.currencyCode}
        </span>
        <input
          data-autofocus
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={kind === "final" ? order.money.grandTotal : undefined}
          className="h-11 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-lg font-semibold tabular-nums text-[var(--text)]"
        />
      </label>
      {kind === "final" && (
        <p className="mt-2 text-[11px] text-[var(--text-muted)]">
          {t("orders.finalFloor", {
            min: formatMoney(order.money.primaryTotal, order.currencyCode),
          })}
        </p>
      )}
    </Modal>
  );
}

const ICON = { className: "h-9 w-9", fill: "none", viewBox: "0 0 24 24" } as const;

function BoxIcon() {
  return (
    <svg {...ICON} aria-hidden="true">
      <path
        d="m12 2 9 5v10l-9 5-9-5V7l9-5zM3 7l9 5 9-5M12 12v10"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function TrendIcon() {
  return (
    <svg {...ICON} aria-hidden="true">
      <path
        d="m3 17 5-5 4 4 6-7M14 9h5v5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function SwapIcon() {
  return (
    <svg {...ICON} aria-hidden="true">
      <path
        d="M3 7h14m0 0-4-4m4 4-4 4M21 17H7m0 0 4 4m-4-4 4-4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function GiftIcon() {
  return (
    <svg {...ICON} aria-hidden="true">
      <path
        d="M20 12v9H4v-9M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function PulseIcon() {
  return (
    <svg {...ICON} aria-hidden="true">
      <path
        d="M2 12h4l3 7 4-14 3 7h6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function CashIcon() {
  return (
    <svg {...ICON} aria-hidden="true">
      <rect
        x="2"
        y="6"
        width="20"
        height="12"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
function PenIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
      <path
        d="M4 20h4L20 8l-4-4L4 16v4z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
