"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { Pill, TONE_CLASS } from "@/components/table/cells";
import { Button } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/shell/icons";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { ErrorState } from "@/components/feedback/ErrorState";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { ProductsCard } from "@/components/orders/ProductsCard";
import { ClientCard } from "@/components/orders/ClientCard";
import { CallsCard } from "@/components/orders/CallsCard";
import { StatusCard } from "@/components/orders/StatusCard";
import { FinanceCard } from "@/components/orders/FinanceCard";
import { TotalsCard } from "@/components/orders/TotalsCard";
import { ActivityCard } from "@/components/orders/ActivityCard";
import {
  fetchOrder,
  fetchOrderActivity,
  fetchOrderNeighbors,
  STATUS_TONE,
  TYPE_LABEL,
  TYPE_TONE,
  type OrderActivityRow,
  type OrderDetail,
  type OrderNeighbors,
} from "@/lib/api/orders";

/**
 * Order view.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THIS FILE COMPOSES. IT DOES NOT DECIDE
 * ═════════════════════════════════════════════════════════════════════════════
 * Every section is its own component with its own dialogs, its own loading and
 * its own rules. What lives here is the layout, the two fetches, and ONE
 * refetch function passed down — so a status change and a line edit converge on
 * the same reload path instead of eight components each inventing one.
 *
 * The previous version of this page was ~620 lines holding all six sections,
 * three inline dialogs and a `window.prompt`. Splitting it is not tidiness: the
 * products table and the call log have nothing to say to each other, and the
 * only thing they shared was a `busy` flag they both fought over.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE LAYOUT, AND WHY IT IS THIS ORDER
 * ─────────────────────────────────────────────────────────────────────────────
 *   1  products                        full width — the basket is the order
 *   2  client (left) · totals (right)
 *   3  status (left) · calls   (right)
 *   4  finance (left) · activity (right)
 *
 * Totals sits beside the client because that is the pair read out loud on the
 * call — "your order comes to X, delivered to Y" — and the tiles are short
 * enough to fit the client form's height without leaving a hole.
 *
 * Calls sits beside Status because both are worked in the same motion — the
 * agent logs the attempt and moves the status right after, on one screen with
 * no scrolling between them. Finance drops down beside Activity: both are
 * read-only history a manager checks after the fact, not something touched
 * mid-call.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * EVERY CAPABILITY COMES FROM THE SERVER
 * ─────────────────────────────────────────────────────────────────────────────
 * `order.can` is permissions × state machine, resolved server-side. Nothing in
 * this tree computes "may I?" from a status or a role — two copies of a
 * transition table drift, and the copy in the browser is the one that offers an
 * illegal move and then eats a 409.
 */
export default function OrderViewPage() {
  const { t } = useI18n();
  const params = useParams<{ id: string }>();
  // The wrapped router: Prev/Next then ride the app's global navigation
  // overlay, the same one every other page transition uses, instead of the
  // bare "Loading…" fallback flashing between orders.
  const router = useAppRouter();
  const id = params?.id;

  // THE FULL ORDER PAGE IS STAFF-ONLY. A merchant reaches an order through the
  // read-only quick-look popup on the list and nothing else — this route is the
  // editable surface (status, client, lines, calls), so a merchant landing here
  // by a typed URL or a stale link gets 403, not the page. The backend `order`
  // query stays open to him (the popup uses it); the block is the route.
  const isMerchant = useDashboardUser()?.roleKey === "merchant";

  const [order, setOrder] = React.useState<OrderDetail | null>(null);
  const [activity, setActivity] = React.useState<OrderActivityRow[]>([]);
  const [nav, setNav] = React.useState<OrderNeighbors | null>(null);
  const [failed, setFailed] = React.useState<string | null>(null);

  /**
   * The one reload path.
   *
   * Both requests go together and land together: the timeline explains the
   * document, and refreshing one without the other produces a page whose
   * activity feed disagrees with the status above it for a few hundred
   * milliseconds — which reads as a bug every single time.
   */
  const reload = React.useCallback(async (): Promise<void> => {
    if (!id || isMerchant) return;
    try {
      const [o, a, n] = await Promise.all([
        fetchOrder(id),
        fetchOrderActivity(id),
        // The pager set moves as orders are worked, so it refreshes on the same
        // path as everything else rather than once on mount.
        fetchOrderNeighbors(id),
      ]);
      setOrder(o);
      setActivity(a);
      setNav(n);
      setFailed(null);
    } catch (e) {
      const message = (e as Error).message;
      // Only toast when there is already something on screen. On the FIRST
      // load a toast over an empty page says nothing about what to do next —
      // the inline message does.
      if (order) notify.error(message);
      setFailed(message);
    }
  }, [id, order, isMerchant]);

  React.useEffect(() => {
    void reload();
    // Deliberately keyed on the id alone. `reload` closes over `order` so that
    // it can decide between a toast and an inline error; depending on it here
    // would refetch on every successful fetch, forever.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Staff-only route — see `isMerchant` above. After every hook, before the
  // page does anything with `order`.
  if (isMerchant) {
    return <ErrorState code={403} showBack homeHref="/orders" />;
  }

  if (!order) {
    return (
      <div className="py-16 text-center text-sm text-[var(--text-muted)]">
        {failed ?? t("common.loading")}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Header.
          - `#id` is the identifier, with a copy control that yields the bare
            number (no `#`).
          - Type + status live in ONE widget, tinted by the order type so it
            reads at a glance.
          - Stock / Finance are presence indicators, not the finance card's job
            to explain — two circles, each with a tooltip on hover or focus.
          - The order id is the only identifier shown.
          - Prev / Next walks the caller's pending+processing queue by id (see
            `fetchOrderNeighbors`): deterministic, never wraps, cannot loop. */}
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="flex items-center gap-1.5 text-lg font-semibold text-[var(--text-strong)]">
          <span>#{order.id}</span>
          <CopyIdButton id={order.id} label={t("orders.copyId")} />
        </h1>

        {/* Which merchant owns the order — always shown. The server sends
            `#<id>` for everyone and `#<id> <username>` for a `users.viewPii`
            holder; the chip renders that string verbatim, hard-capped and
            truncating, with the full value one hover away. */}
        <MerchantChip
          id={order.merchantId}
          name={order.merchantLabel}
          label={t("orders.merchant")}
        />

        {/* Two separate widgets: the type carries the type colour, the status
            keeps its own status colour. */}
        <Pill tone={TYPE_TONE[order.type]}>{TYPE_LABEL[order.type]}</Pill>
        <Pill tone={STATUS_TONE[order.status]}>{t(order.statusLabelKey)}</Pill>
        {/* Latest carrier status — only while in DIP, small, beside the pill. */}
        {order.status === "dip" && order.qsSubstatus && (
          <span className="text-[11px] text-[var(--text-muted)]">
            {order.qsSubstatus}
          </span>
        )}
        {order.status === "dip" && order.qsAwb && (
          <Button
            size="sm"
            variant="warning"
            onClick={() =>
              router.push(`/shipment-tracking?awb=${encodeURIComponent(order.qsAwb!)}`)
            }
          >
            {t("orders.tracking")}
          </Button>
        )}
        {/* Dispatch sub-stage — only ever set on a logistic order in wfd. */}
        {order.dispatchStageLabelKey && (
          <Pill tone="neutral">{t(order.dispatchStageLabelKey)}</Pill>
        )}

        {/* Same chip palette as the pills beside them — Stock reads as
            `warning`, Finance as `success`. */}
        <HeaderIndicator
          active={order.stockManaged}
          icon="warehouses"
          label={t("orders.stockManagement")}
          activeClass={TONE_CLASS.warning}
        />
        <HeaderIndicator
          active={order.financeManaged}
          icon="wallet"
          label={t("orders.finance")}
          activeClass={TONE_CLASS.success}
        />

        <nav className="ml-auto flex items-center gap-1">
          <PagerButton
            dir="prev"
            targetId={nav?.prevId ?? null}
            label={t("orders.prev")}
            onGo={(oid) => router.push(`/orders/${oid}`)}
          />
          <PagerButton
            dir="next"
            targetId={nav?.nextId ?? null}
            label={t("orders.next")}
            onGo={(oid) => router.push(`/orders/${oid}`)}
          />
        </nav>
      </header>

      <ProductsCard order={order} onChanged={reload} />

      <div className="grid gap-3 xl:grid-cols-2">
        {/* KEYED ON THE SAVED CLIENT STATE. A refetch that changed the client
            remounts the form with the new values; a refetch caused by a status
            move or a logged call does not, so it cannot wipe what the agent is
            half way through typing. */}
        <ClientCard
          key={`${order.clientPhoneE164}:${order.clientCity?.id ?? ""}:${order.clientArea?.id ?? ""}`}
          order={order}
          onSaved={reload}
        />
        <TotalsCard order={order} onChanged={reload} />
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        {/* Keyed on the status so a move clears the pending selection and its
            reason picker without an effect chasing the change. */}
        <StatusCard
          key={`${order.status}:${order.epoch}`}
          order={order}
          activity={activity}
          onChanged={reload}
        />
        <CallsCard order={order} onLogged={reload} />
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        <FinanceCard order={order} />
        <ActivityCard rows={activity} />
      </div>
    </div>
  );
}

/**
 * Copy the bare order id (no `#`) to the clipboard. Swaps to a tick for a beat
 * so the click has visible feedback without a toast for something this small.
 */
function CopyIdButton({ id, label }: { id: string; label: string }) {
  const [done, setDone] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        void navigator.clipboard
          .writeText(id)
          .then(() => {
            setDone(true);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => setDone(false), 1200);
          })
          .catch(() => notify.error(label));
      }}
      className="grid h-6 w-6 place-items-center rounded-md text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
    >
      <Icon name={done ? "check" : "copy"} size={13} />
    </button>
  );
}

/**
 * "Which merchant owns this order" — id + name, shown only to a caller the
 * server says may see it (`order.can.viewMerchant`).
 *
 * THE NAME IS HARD-CAPPED. A merchant display name is free text and can be a
 * paragraph; without a ceiling it shoves the pager off the header or wraps the
 * row three deep. `max-w` + `truncate` clip it, `title` keeps the whole string
 * one hover away, and the numeric id — always short — is never truncated so the
 * order stays identifiable even when the name is clipped to nothing.
 */
function MerchantChip({
  id,
  name,
  label,
}: {
  id: string;
  name: string | null;
  label: string;
}) {
  // The server sends the app-wide merchant identity ready-formatted:
  // `#<id> <username>` for a `users.viewPii` holder, `#<id>` alone otherwise.
  // Render it verbatim — the id is already in the string — and only fall back
  // to the bare id if the label is somehow absent.
  const ref = name ?? `#${id}`;
  return (
    <Pill tone="neutral" title={`${label}: ${ref}`}>
      <Icon name="store" size={11} />
      <span className="max-w-[11rem] truncate tabular-nums sm:max-w-[16rem]">
        {ref}
      </span>
    </Pill>
  );
}

/**
 * Stock / Finance presence indicator — a circle, filled when the policy is on,
 * muted when off. The name shows in a tooltip on hover and on focus (a click
 * focuses it, so "tap to see it" works on touch too).
 */
function HeaderIndicator({
  active,
  icon,
  label,
  activeClass,
}: {
  active: boolean;
  icon: IconName;
  label: string;
  /** Colour when the policy is on — one hue per indicator, theme-aware. */
  activeClass: string;
}) {
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        aria-label={label}
        title={label}
        className={cn(
          "grid h-7 w-7 place-items-center rounded-full border transition",
          active
            ? cn("border-transparent", activeClass)
            : "border-[var(--border)] text-[var(--text-muted)] opacity-60",
        )}
      >
        <Icon name={icon} size={14} />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute left-1/2 top-full z-10 mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-black/85 px-2 py-1 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {label}
      </span>
    </span>
  );
}

/**
 * One arm of the order pager. Disabled — not hidden — at the end of the queue,
 * so the control keeps its shape and the user can see they have reached the
 * edge rather than wondering where the button went.
 */
function PagerButton({
  dir,
  targetId,
  label,
  onGo,
}: {
  dir: "prev" | "next";
  targetId: string | null;
  label: string;
  onGo: (orderId: string) => void;
}) {
  const chevron = (
    <Icon
      name="chevronEnd"
      size={14}
      className={dir === "prev" ? "rotate-180" : undefined}
    />
  );
  return (
    <button
      type="button"
      disabled={!targetId}
      onClick={() => targetId && onGo(targetId)}
      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text)] transition hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-40"
    >
      {dir === "prev" && chevron}
      {label}
      {dir === "next" && chevron}
    </button>
  );
}
