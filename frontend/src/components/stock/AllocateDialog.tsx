"use client";

import * as React from "react";
import { useExpiryPrompt, withExpiry } from "@/components/stock/ExpiryDatePrompt";
import { Button } from "@/components/ui/Button";
import { Modal, Spinner } from "@/components/ui/Modal";
import { CountryFlag } from "@/lib/flag";
import { cn } from "@/lib/cn";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  allocateSkuLists,
  fetchSkuLists,
  confirmTotalChange,
  isExcessRefusal,
  type SkuListEntry,
} from "@/lib/api/sku-list";

/**
 * ALLOCATE — hand a physical SKU's unallocated units to its owners.
 *
 * One SKU (the product page) or many (after a QS sync / the Stock Management
 * "Allocate" button). Per owner: current stock, − / + (one unit per click) and
 * a number box. The +/− buttons stop at what is left to allocate; typing past
 * it is allowed but the save then asks the person to confirm that the excess
 * changes the physical stock — their call, recorded under their name.
 *
 * Everything is saved in ONE request and ONE transaction on the server.
 */

const nf = new Intl.NumberFormat("en-US");

type AllocateDialogProps = {
  open: boolean;
  /** Physical SKU ids to show (bulk), or… */
  ids?: string[];
  /** …every physical SKU of one product, or… */
  productId?: number;
  /** …every physical SKU anywhere that has something to allocate. */
  onlyUnallocated?: boolean;
  onClose: () => void;
  onDone: () => void;
};

/**
 * Mounted fresh on every open (keyed), so no state from a previous window can
 * leak into the next one and nothing has to be reset inside an effect.
 */
export function AllocateDialog(props: AllocateDialogProps): React.JSX.Element | null {
  const [opened, setOpened] = React.useState(0);
  const [wasOpen, setWasOpen] = React.useState(props.open);
  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    if (props.open) setOpened((n) => n + 1);
  }
  if (!props.open) return null;
  return <AllocateBody key={opened} {...props} />;
}

function AllocateBody({
  ids,
  productId,
  onlyUnallocated,
  onClose,
  onDone,
}: AllocateDialogProps): React.JSX.Element {
  const [entries, setEntries] = React.useState<SkuListEntry[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [moves, setMoves] = React.useState<Record<string, number>>({});
  const [busy, setBusy] = React.useState(false);
  const expiry = useExpiryPrompt();

  const idsKey = (ids ?? []).join(",");
  React.useEffect(() => {
    let alive = true;
    fetchSkuLists({
      productId,
      ids: ids && ids.length ? ids : undefined,
      onlyUnallocated: onlyUnallocated || undefined,
    })
      .then((list) => alive && setEntries(list.filter((e) => e.owners.length > 0 && (e.unallocated !== 0 || !onlyUnallocated))))
      .catch((e: unknown) => alive && setError(friendlyMessage(e).message));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, productId, onlyUnallocated]);

  const key = (listId: string, skuId: string): string => `${listId}:${skuId}`;
  const leftOf = (e: SkuListEntry): number =>
    e.unallocated - e.owners.reduce((a, o) => a + (moves[key(e.id, o.skuId)] ?? 0), 0);

  const setMove = (e: SkuListEntry, skuId: string, raw: number): void => {
    const owner = e.owners.find((o) => o.skuId === skuId);
    if (!owner) return;
    const n = Math.max(-owner.stock, Math.trunc(Number.isFinite(raw) ? raw : 0));
    setMoves((m) => ({ ...m, [key(e.id, skuId)]: n }));
  };

  const step = (e: SkuListEntry, skuId: string, dir: 1 | -1): void => {
    const cur = moves[key(e.id, skuId)] ?? 0;
    const left = leftOf(e);
    // The buttons never cross the remaining amount: + only while units are
    // left to give, − only while units are missing (negative balance) or this
    // owner was given some in this window.
    if (dir === 1 && left <= 0) return;
    if (dir === -1 && left >= 0 && cur <= 0) return;
    setMove(e, skuId, cur + dir);
  };

  const items = (entries ?? [])
    .map((e) => ({
      skuListId: e.id,
      expectedStock: e.stock,
      moves: e.owners
        .map((o) => ({ skuId: o.skuId, qty: moves[key(e.id, o.skuId)] ?? 0 }))
        .filter((m) => m.qty !== 0),
    }))
    .filter((i) => i.moves.length > 0);

  const save = async (): Promise<void> => {
    if (items.length === 0) return;
    setBusy(true);
    try {
      try {
        await allocateSkuLists(items, false);
      } catch (e) {
        if (!isExcessRefusal(e)) throw e;
        const ok = await confirmTotalChange(e);
        if (!ok) {
          setBusy(false);
          return;
        }
        // Perishable: only the confirmed EXCESS is new physical units, so the
        // expiry prompt can only come from this second call. Each raised owner
        // row is shown with at most its entry's excess.
        const rows = (entries ?? []).flatMap((en) => {
          const excess = Math.max(0, -leftOf(en));
          return excess === 0
            ? []
            : en.owners
                .map((o) => ({ o, qty: Math.min(excess, moves[key(en.id, o.skuId)] ?? 0) }))
                .filter((r) => r.qty > 0)
                .map((r) => ({ key: r.o.skuId, skuCode: en.code, qty: r.qty }));
        });
        const done = await withExpiry(expiry.ask, rows, (dates) =>
          allocateSkuLists(
            dates
              ? items.map((i) => ({
                  ...i,
                  moves: i.moves.map((m) => ({ ...m, expiresAt: dates[m.skuId] })),
                }))
              : items,
            true,
          ),
        );
        if (!done) {
          setBusy(false);
          return;
        }
      }
      notify.success("Stock allocated");
      onDone();
      onClose();
    } catch (err) {
      const { message, reference } = friendlyMessage(err);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
    {expiry.element}
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="lg"
      title="Allocate stock"
      description="Hand the physical stock that belongs to no owner yet to the drop-shipping lane and the Services merchants."
      loading={!entries && !error}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button size="sm" variant="primary" disabled={busy || items.length === 0} onClick={() => void save()}>
            {busy && <Spinner />}
            Save
          </Button>
        </>
      }
    >
      {error ? (
        <p className="p-4 text-center text-sm text-danger">{error}</p>
      ) : entries && entries.length === 0 ? (
        <p className="p-4 text-center text-sm text-[var(--text-muted)]">Nothing to allocate.</p>
      ) : (
        <div className="max-h-[60vh] space-y-4 overflow-y-auto pe-1">
          {(entries ?? []).map((e) => {
            const left = leftOf(e);
            return (
              <section key={e.id} className="rounded-[var(--radius-md)] border border-[var(--border)]">
                <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--border)] px-3 py-2">
                  <CountryFlag code={e.countryCode} size={14} className="rounded-[2px]" />
                  <span className="font-mono text-[12.5px] font-bold text-[var(--text)]">{e.code}</span>
                  <span className="min-w-0 truncate text-xs text-[var(--text-muted)]" title={e.productTitle}>
                    {e.productTitle}
                  </span>
                  <span className="ms-auto text-xs text-[var(--text-muted)]">
                    Physical <b className="tabular-nums text-[var(--text)]">{nf.format(e.stock)}</b>
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11.5px] font-bold tabular-nums",
                      left === 0
                        ? "bg-success/12 text-success"
                        : left > 0
                          ? "bg-warning/15 text-[var(--text)]"
                          : "bg-danger/12 text-danger",
                    )}
                  >
                    To allocate {left > 0 ? "+" : ""}
                    {nf.format(left)}
                  </span>
                </header>
                <table className="w-full text-[12.5px]">
                  <thead>
                    <tr className="text-[10.5px] uppercase tracking-wide text-[var(--text-muted)]">
                      <th className="px-3 py-1.5 text-start font-semibold">Owner</th>
                      <th className="px-3 py-1.5 text-end font-semibold">Current</th>
                      <th className="px-3 py-1.5 text-center font-semibold">Change</th>
                      <th className="px-3 py-1.5 text-end font-semibold">After</th>
                    </tr>
                  </thead>
                  <tbody>
                    {e.owners.map((o) => {
                      const mv = moves[key(e.id, o.skuId)] ?? 0;
                      return (
                        <tr key={o.skuId} className="border-t border-[var(--border)]/60">
                          <td className="px-3 py-1.5">
                            <span className="font-semibold text-[var(--text)]">
                              {o.saleType === "wholesale" ? (o.merchantName ?? "Merchant") : "Drop-shipping"}
                            </span>
                            <span className="ms-1.5 text-[11px] text-[var(--text-muted)]">
                              {o.saleType === "wholesale" ? "Services" : "Platform"}
                              {o.variety ? ` · ${o.variety}` : ""}
                              {!o.active ? " · inactive" : ""}
                            </span>
                          </td>
                          <td className="px-3 py-1.5 text-end tabular-nums">{nf.format(o.stock)}</td>
                          <td className="px-3 py-1.5">
                            {o.editable ? (
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  aria-label="Take one unit"
                                  onClick={() => step(e, o.skuId, -1)}
                                  className="grid h-7 w-7 place-items-center rounded-[var(--radius-sm)] border border-[var(--border)] font-bold hover:bg-[var(--surface-muted)]"
                                >
                                  −
                                </button>
                                <input
                                  type="number"
                                  step={1}
                                  value={mv}
                                  onChange={(ev) => setMove(e, o.skuId, Number(ev.target.value))}
                                  className="h-7 w-20 rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent px-2 text-center tabular-nums"
                                  aria-label={`Change for ${o.merchantName ?? "drop-shipping"}`}
                                />
                                <button
                                  type="button"
                                  aria-label="Give one unit"
                                  onClick={() => step(e, o.skuId, 1)}
                                  className="grid h-7 w-7 place-items-center rounded-[var(--radius-sm)] border border-[var(--border)] font-bold hover:bg-[var(--surface-muted)]"
                                >
                                  +
                                </button>
                              </div>
                            ) : (
                              <p className="text-center text-[11px] text-[var(--text-muted)]">Seller&apos;s own units — read-only</p>
                            )}
                          </td>
                          <td
                            className={cn(
                              "px-3 py-1.5 text-end font-semibold tabular-nums",
                              mv > 0 && "text-success",
                              mv < 0 && "text-danger",
                            )}
                          >
                            {nf.format(o.stock + mv)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            );
          })}
        </div>
      )}
    </Modal>
    </>
  );
}
