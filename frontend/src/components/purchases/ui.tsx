"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { CountryFlag } from "@/lib/flag";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { authStore } from "@/lib/auth-store";
import { downloadUrl } from "@/lib/api-url";
import { formatMoney } from "@/lib/api/wallet";
import { toAbsolute } from "@/lib/api/media";
import { pollExportJob, type ExportJob } from "@/lib/api/exports";
import {
  HIDDEN,
  fetchPurchaseOptions,
  type PurchaseCountry,
  type PurchaseFormat,
  type PurchaseFormOptions,
  type PurchaseOrderRow,
  type PurchasePaymentState,
  type PurchaseStatus,
} from "@/lib/api/purchases";
import { STATUS_ICON as ORDER_ICON } from "@/app/(dash)/orders/OrderStatusBadge";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { DropdownItem, GlassDropdown } from "@/components/shell/GlassDropdown";
import { Icon } from "@/components/shell/icons";
import { Pill, type Tone } from "@/components/table/cells";
import { Button } from "@/components/ui/Button";
import { ImageZoom } from "@/components/ui/ImageZoom";

/** Shared pieces of the Order Purchases section (145). */

export const DEFAULT_CURRENCY = "SAR";
export const MAX_AMOUNT = 999_999;

// ── Hooks ───────────────────────────────────────────────────────────────────

export function useCan(): (key: string) => boolean {
  const user = useDashboardUser();
  const set = React.useMemo(() => new Set(user?.permissions ?? []), [user]);
  return React.useCallback((key: string) => set.has(key), [set]);
}

/** Runs one write: a busy flag, the error as a toast, `true` when it worked. */
export function useRun(): { busy: boolean; run: (job: () => Promise<void>) => Promise<boolean> } {
  const [busy, setBusy] = React.useState(false);
  // State arrives a render late; the ref stops the second click of a double click.
  const running = React.useRef(false);
  const run = React.useCallback(async (job: () => Promise<void>) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    try {
      await job();
      return true;
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  return { busy, run };
}

/** Enter in a dropdown's search box must not submit the form around it. */
export function keepEnter(e: React.KeyboardEvent): void {
  if (e.key === "Enter" && (e.target as HTMLElement).getAttribute("role") === "combobox") e.preventDefault();
}

const EMPTY: PurchaseFormOptions = { suppliers: [], countries: [], currencies: [DEFAULT_CURRENCY], rates: [] };
let cached: { at: number; data: Promise<PurchaseFormOptions> } | null = null;

/** Suppliers, countries and currencies for every select. One request a minute, shared. */
export function usePurchaseOptions(): PurchaseFormOptions {
  const [data, setData] = React.useState<PurchaseFormOptions>(EMPTY);
  React.useEffect(() => {
    let alive = true;
    if (!cached || Date.now() - cached.at > 60_000) {
      const request = fetchPurchaseOptions();
      cached = { at: Date.now(), data: request };
      request.catch(() => (cached = null));
    }
    cached.data.then((d) => alive && setData(d)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return data;
}
/** After a supplier is added, edited or removed. */
export const refreshPurchaseOptions = (): void => {
  cached = null;
};

export function useCountryName(): (c: PurchaseCountry | undefined) => string {
  const { locale } = useI18n();
  return React.useCallback((c) => (c ? (locale === "ar" ? c.nameAr : c.nameEn) : "—"), [locale]);
}

// ── Small pieces ────────────────────────────────────────────────────────────

export const STATUS_TONE: Record<PurchaseStatus, Tone> = {
  pending: "neutral",
  payment_approval: "warning",
  processing: "info",
  finished: "success",
  cancelled: "danger",
};
const PAY_TONE: Record<PurchasePaymentState, Tone> = { unset: "neutral", credit: "warning", paid: "success" };

function Coin({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M15 8.8c-.6-.9-1.7-1.3-3-1.3-1.7 0-3 .8-3 2.2 0 3 6 1.6 6 4.6 0 1.4-1.3 2.2-3 2.2-1.3 0-2.4-.4-3-1.3M12 5.7v12.6" />
    </svg>
  );
}

/** The Orders page's icons and motions. */
const MARKS = {
  pending: [ORDER_ICON.pending, "cs-ost-flip"],
  payment_approval: [Coin, "cs-ost-coin"],
  processing: [ORDER_ICON.dip, "cs-ost-drive"],
  finished: [ORDER_ICON.confirmed, "cs-ost-pulse"],
  cancelled: [ORDER_ICON.cancelled, "cs-ost-shake"],
  notReceived: [ORDER_ICON.delayed, "cs-ost-shake"],
  partlyReceived: [ORDER_ICON.wfd, "cs-ost-bob"],
  received: [ORDER_ICON.delivered, "cs-ost-pulse"],
} satisfies Record<string, [icon: (p: { className?: string }) => React.ReactNode, motion: string]>;

/** A small moving icon that says what the label means. */
export function MovingMark({ of }: { of: keyof typeof MARKS }) {
  const [Mark, motion] = MARKS[of];
  return <Mark className={cn("cs-ost shrink-0", motion)} />;
}

export function StatusTag({ status }: { status: PurchaseStatus }) {
  const { t } = useI18n();
  return (
    <Pill tone={STATUS_TONE[status]}>
      <MovingMark of={status} />
      <span>{t(`pur.status.${status}`)}</span>
    </Pill>
  );
}

/** From Processing on, products and totals are locked. */
export const isLocked = (o: PurchaseOrderRow): boolean => o.status === "processing" || o.status === "finished";
/** May this person change the order's products and totals right now? */
export const canEditMoney = (can: (key: string) => boolean, o: PurchaseOrderRow): boolean =>
  can("purchases.orders.edit") && !o.deleted && o.status !== "cancelled" && (!isLocked(o) || can("purchases.orders.editLocked"));
/** Still to pay. Before the first payment that is all of it. */
export const leftToPay = (o: PurchaseOrderRow): string => o.remaining ?? o.owed ?? "0";
/** Is anything left to pay? Also for someone who may not see how much. */
export const owesMoney = (o: PurchaseOrderRow): boolean => (leftToPay(o) === HIDDEN ? o.paymentState !== "paid" : Number(leftToPay(o)) > 0);

/** Unset / Credit / Paid. A part payment also says how much. */
/** `plain`: just the word, without what is left to pay. */
export function PayTag({ order, plain, children }: { order: PurchaseOrderRow; plain?: boolean; children?: React.ReactNode }) {
  const { t } = useI18n();
  const part = !plain && order.paymentState === "credit" && Number(order.paid ?? 0) > 0;
  return (
    <Pill tone={PAY_TONE[order.paymentState]}>
      {t(`pur.pay.${order.paymentState}`)}
      {part && (
        <span className="font-medium tabular-nums">
          {money(order.remaining)} / {money(order.owed)}
        </span>
      )}
      {children}
    </Pill>
  );
}

export function CopyRef({ value, className }: { value: string; className?: string }) {
  const { t } = useI18n();
  const [done, setDone] = React.useState(false);
  return (
    <button
      type="button"
      title={done ? t("pur.copied") : t("pur.copy")}
      aria-label={`${value}, ${t("pur.copy")}`}
      onClick={(e) => {
        e.stopPropagation();
        void navigator.clipboard
          ?.writeText(value)
          .then(() => {
            setDone(true);
            window.setTimeout(() => setDone(false), 1200);
          })
          .catch(() => undefined);
      }}
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-bold tabular-nums transition-colors",
        done
          ? "bg-success/10 text-success"
          : "bg-primary-500/10 text-primary-600 hover:bg-primary-500/20 dark:text-primary-300",
        className,
      )}
    >
      {value}
      <Icon name={done ? "check" : "copy"} size={11} strokeWidth={2.4} />
    </button>
  );
}

const DAY = 86_400_000;
/** This section counts its days in Cairo, the same as the server. */
const TZ = { timeZone: "Africa/Cairo" } as const;
export const dayOf = (iso: string | Date): string => new Date(iso).toLocaleDateString("en-CA", TZ);
export const today = (): string => dayOf(new Date());
/** A picked day as a moment: noon in Cairo. Today is `null`, the server's own clock. */
export const dayMoment = (day: string): string | null => (day && day !== today() ? `${day}T10:00:00.000Z` : null);

/** The deadline under an order's ID. Nothing once it is closed. */
export function DeadlineTag({ order }: { order: PurchaseOrderRow }) {
  if (!order.deadline || ["finished", "cancelled"].includes(order.status)) return null;
  return (
    <Pill tone={order.deadline < today() ? "danger" : "warning"}>
      <Icon name="alertTriangle" size={11} />
      {shortDate(order.deadline)}
    </Pill>
  );
}

/** Keeps "24 Dec 2026", "-5.00 SAR" and "+4" in that order inside Arabic text. */
export const ltr = (s: string): string => `\u2066${s}\u2069`;
/** A quantity offer: from this many pieces up. */
export const fromQty = (qty: number): string => ltr(`${qty.toLocaleString("en-US")}+`);

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  // A plain day has no hour to move.
  const d = new Date(iso);
  const zone = iso.length === 10 ? { timeZone: "UTC" } : TZ;
  return Number.isNaN(d.getTime()) ? "—" : ltr(d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", ...zone }));
}
export function shortTime(iso: string): string {
  const d = new Date(iso);
  return ltr(`${shortDate(iso)}, ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", ...TZ })}`);
}
export const daysAgo = (iso: string): number => Math.floor((Date.now() - new Date(iso).getTime()) / DAY);

/** A name on one line. An English name in the Arabic view (or the reverse) is
 *  still cut at its end, and still sits on the page's own side. */
export function Name({ children, className }: { children: string; className?: string }) {
  const { dir } = useI18n();
  return (
    <span dir="auto" title={children} className={cn("block truncate", dir === "rtl" ? "text-right" : "text-left", className)}>
      {children}
    </span>
  );
}

export function SupplierMark({ name, logo, size = 32 }: { name: string; logo: string | null; size?: number }) {
  if (logo) {
    return (
      <ImageZoom
        src={toAbsolute(logo)}
        alt={name}
        width={size}
        height={size}
        className="shrink-0 rounded-full border border-[var(--border)] object-cover"
        style={{ width: size, height: size, cursor: "zoom-in" }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="grid shrink-0 place-items-center rounded-full bg-primary-500/10 text-primary-600 dark:text-primary-300"
    >
      <Icon name="storefront" size={Math.round(size * 0.5)} />
    </span>
  );
}

export function Cover({ src, alt, size = 32 }: { src: string | null; alt: string; size?: number }) {
  return src ? (
    <ImageZoom
      src={toAbsolute(src)}
      alt={alt}
      width={size}
      height={size}
      className="shrink-0 rounded object-cover"
      style={{ width: size, height: size, cursor: "zoom-in" }}
    />
  ) : (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="grid shrink-0 place-items-center rounded bg-[var(--surface-muted)] text-[var(--text-muted)]"
    >
      <Icon name="products" size={Math.round(size * 0.45)} />
    </span>
  );
}

export function CountryTag({ country }: { country: PurchaseCountry | undefined }) {
  const name = useCountryName();
  if (!country) return <>—</>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <CountryFlag code={country.code} size={16} />
      {name(country)}
    </span>
  );
}

/** Square icon button for the ends of short rows. */
export function SquareButton({
  label,
  tone = "default",
  children,
  ...rest
}: { label: string; tone?: "default" | "primary" | "danger" } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      {...rest}
      className={cn(
        "grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-md)] border border-[var(--border)] transition-colors disabled:opacity-40",
        tone === "danger"
          ? "text-danger hover:border-danger/40 hover:bg-danger/10"
          : tone === "primary"
            ? "text-primary-600 hover:border-primary-500/40 hover:bg-primary-500/10 dark:text-primary-300"
            : "text-[var(--text-body)] hover:bg-[var(--surface-muted)]",
        rest.className,
      )}
    >
      {children}
    </button>
  );
}

export function EmptyNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] px-4 py-6 text-center text-sm text-[var(--text-muted)]">
      {children}
    </p>
  );
}

/** Bars shaped like the rows that will replace them. */
export function LoadingRows({ rows = 3 }: { rows?: number }) {
  const { t } = useI18n();
  return (
    <div role="status" aria-label={t("common.loading")} className="flex flex-col gap-2">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className="h-11 animate-pulse rounded-[var(--radius-md)] bg-[var(--surface-muted)]" />
      ))}
    </div>
  );
}

/** A titled block, on the edit page and inside the short view. */
export function Block({
  title,
  actions,
  children,
  className,
  dense,
}: {
  title: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** Almost no padding: the short view, which has to fit a phone. */
  dense?: boolean;
}) {
  return (
    <section className={cn("rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]", className)}>
      <header className={cn("flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)]", dense ? "px-2.5 py-1" : "min-h-12 px-4 py-2")}>
        <h2 className="text-sm font-semibold">{title}</h2>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <div className={dense ? "px-2.5 py-1.5" : "p-4"}>{children}</div>
    </section>
  );
}

/** Title row of a list page. The table hides its own so Export can be a dropdown. */
export function PageHead({
  title,
  count,
  children,
}: {
  title: React.ReactNode;
  count?: number | null;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
        {count != null && (
          <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--text-body)]">
            {count}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

// ── Money ───────────────────────────────────────────────────────────────────

/** Digits and up to 2 decimals, nothing else. */
export function cleanAmount(raw: string): string {
  const v = raw.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/,/g, ".").replace(/[^\d.]/g, "");
  const [whole, ...rest] = v.split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
}
export const isPrice = (v: string): boolean => Number(v) >= 0.01 && Number(v) < MAX_AMOUNT + 1;

/** One number with its currency as a small select inside the field. */
export function MoneyInput({
  value,
  onChange,
  currency,
  onCurrency,
  currencies,
  label,
  invalid,
  disabled,
  placeholder,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  currency: string;
  /** Left out: the currency is text, not a choice. */
  onCurrency?: (c: string) => void;
  currencies?: string[];
  label: string;
  invalid?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex h-10 min-w-0 items-center rounded-[var(--radius-md)] border bg-[var(--surface)] transition-colors focus-within:ring-2",
        invalid
          ? "border-danger ring-2 ring-danger/35"
          : "border-[var(--border)] focus-within:border-primary-500 focus-within:ring-[var(--ring)]/30",
        disabled && "opacity-60",
        className,
      )}
    >
      <input
        inputMode="decimal"
        aria-label={label}
        aria-invalid={invalid || undefined}
        value={value}
        disabled={disabled}
        placeholder={placeholder ?? "0"}
        onChange={(e) => onChange(cleanAmount(e.target.value))}
        className="h-full w-full min-w-0 bg-transparent px-2.5 text-sm tabular-nums outline-none"
      />
      {onCurrency ? (
        <select
          aria-label={`${label} currency`}
          value={currency}
          disabled={disabled}
          onChange={(e) => onCurrency(e.target.value)}
          className="h-full w-14 shrink-0 cursor-pointer rounded-e-[var(--radius-md)] border-s border-[var(--border)] bg-[var(--surface-muted)] px-0.5 text-[11px] font-semibold text-[var(--text-body)] outline-none"
        >
          {(currencies?.includes(currency) ? currencies : [currency, ...(currencies ?? [])]).map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      ) : (
        <span className="shrink-0 pe-2.5 text-[11px] font-semibold text-[var(--text-muted)]">{currency}</span>
      )}
    </span>
  );
}

/** Decimals only when there are some: 1,234,567 but 1,234,567.50. */
export const money = (v: string | null | undefined, cur?: string): string => {
  if (v === HIDDEN) return HIDDEN;
  const text = formatMoney(v, cur).replace(/\.00(?= |$)/, "");
  return Number(v) < 0 ? ltr(text) : text;
};

/** A column's total. Stars when a number in it is hidden, nothing when there is none. */
export const addUp = (values: Array<string | null>): string | null =>
  values.includes(HIDDEN)
    ? HIDDEN
    : values.every((v) => v === null)
      ? null
      : String(values.reduce((sum, v) => sum + Math.round(Number(v ?? 0) * 100), 0) / 100);

/** Red when we would sell under cost. */
export function MarginText({ value, currency }: { value: string | null; currency?: string }) {
  if (value == null) return <>—</>;
  if (value === HIDDEN) return <>{HIDDEN}</>;
  return (
    <span className={cn("font-semibold tabular-nums", Number(value) < 0 ? "text-danger" : "text-success")}>
      {money(value, currency)}
    </span>
  );
}

// ── Export ──────────────────────────────────────────────────────────────────

async function saveJobFile(job: ExportJob): Promise<void> {
  const res = await fetch(downloadUrl(job.downloadUrl ?? ""), {
    headers: { Authorization: `Bearer ${authStore.access ?? ""}` },
  });
  if (!res.ok) throw new Error(`download ${res.status}`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = job.filename ?? "export";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Starts a background export, waits for it and saves the file. */
export async function runExport(start: () => Promise<ExportJob>): Promise<void> {
  let job = await start();
  for (let i = 0; i < 300 && !["ready", "failed"].includes(job.status); i++) {
    await new Promise((r) => setTimeout(r, i < 10 ? 300 : 800));
    job = await pollExportJob(job.id);
  }
  if (job.status !== "ready") throw new Error(job.error ?? "export failed");
  await saveJobFile(job);
}

export function ExportMenu({
  start,
  disabled,
  label,
  variant = "outline",
  side,
  excelOnly,
}: {
  start: (format: PurchaseFormat) => Promise<ExportJob>;
  disabled?: boolean;
  label?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  side?: "top" | "bottom";
  /** No PDF here: the button downloads the Excel at once, without a menu. */
  excelOnly?: boolean;
}) {
  const { t } = useI18n();
  const can = useCan();
  const { busy, run } = useRun();
  const [open, setOpen] = React.useState(false);
  if (!can("purchases.export")) return null;
  const go = (format: PurchaseFormat): void => {
    setOpen(false);
    void run(async () => {
      await runExport(() => start(format));
      notify.success(t("pur.exportReady"));
    });
  };
  if (excelOnly)
    return (
      <Button size="sm" variant={variant} loading={busy} disabled={disabled} onClick={() => go("xlsx")}>
        {label ?? t("pur.export")}
      </Button>
    );
  return (
    <GlassDropdown
      open={open}
      onOpenChange={setOpen}
      side={side}
      trigger={({ toggle }) => (
        <Button size="sm" variant={variant} loading={busy} disabled={disabled} onClick={toggle} aria-haspopup="menu" aria-expanded={open}>
          {label ?? t("pur.export")}
          <Icon name="chevronDown" size={13} />
        </Button>
      )}
    >
      <DropdownItem onClick={() => go("pdf")}>{t("pur.pdf")}</DropdownItem>
      <DropdownItem onClick={() => go("xlsx")}>{t("pur.excel")}</DropdownItem>
    </GlassDropdown>
  );
}
