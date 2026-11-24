"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import {
  fetchClientAgents,
  fetchClientMerchants,
  type ClientPartner,
} from "@/lib/api/clients";
import { money, pct } from "./format";

/**
 * Merchants / Agents pop-up: one small profile card per partner with the
 * numbers of THIS client's orders through them. Same component for both —
 * only the loader differs. Cards are compact (3 columns) so a typical client
 * fits without scrolling; a client with a dozen partners scrolls inside the
 * frame, never the page.
 */
export function PartnersDialog({
  kind,
  clientId,
  clientName,
  onClose,
}: {
  kind: "merchants" | "agents";
  clientId: string | null;
  clientName: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [rows, setRows] = React.useState<ClientPartner[]>([]);
  const [loading, setLoading] = React.useState(true);
  const open = clientId !== null;

  React.useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    setLoading(true);
    (kind === "merchants" ? fetchClientMerchants : fetchClientAgents)(clientId)
      .then((r) => !cancelled && setRows(r))
      .catch((e: Error) => !cancelled && notify.error(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [clientId, kind]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      loading={loading}
      size="xl"
      title={`${t(kind === "merchants" ? "clients.merchants" : "clients.agents")} · ${clientName}`}
    >
      {rows.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">{t("clients.noPartners")}</p>
      ) : (
        <div className="grid max-h-[70vh] grid-cols-1 gap-2.5 overflow-y-auto sm:grid-cols-2">
          {rows.map((p) => (
            <PartnerCard key={p.id} p={p} />
          ))}
        </div>
      )}
    </Modal>
  );
}

function Stat({
  label,
  value,
  tone,
  total,
}: {
  label: string;
  value: number;
  tone?: string;
  /** When given, the share of it is shown beside the number. */
  total?: number;
}) {
  return (
    <div className="flex flex-col items-center rounded-md bg-[var(--surface-muted)] px-1 py-1">
      <span className={`text-sm font-semibold tabular-nums ${tone ?? ""}`}>
        {value}
        {total !== undefined && (
          <span className="ms-0.5 text-[10px] font-medium text-[var(--text-muted)]">
            {pct(value, total)}%
          </span>
        )}
      </span>
      <span className="text-[10px] leading-tight text-[var(--text-muted)]">{label}</span>
    </div>
  );
}

function PartnerCard({ p }: { p: ClientPartner }) {
  const { t } = useI18n();
  const initials = p.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase();
  return (
    <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-2.5">
      <div className="mb-2 flex items-center gap-2">
        {p.avatar ? (
          // eslint-disable-next-line @next/next/no-img-element -- tiny avatar
          <img src={p.avatar} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
        ) : (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-500/10 text-xs font-semibold text-primary-600">
            {initials || "#"}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold" title={p.name}>
            {p.name}
          </p>
          <p className="truncate text-[11px] text-[var(--text-muted)]">
            #{p.id}
            {p.username ? ` · ${p.username}` : ""}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-5 gap-1">
        <Stat label={t("clients.orders")} value={p.total} />
        <Stat label={t("clients.col.confirmed")} value={p.confirmed} total={p.total} tone="text-primary-600" />
        <Stat label={t("clients.col.delivered")} value={p.delivered} total={p.total} tone="text-success" />
        <Stat label={t("clients.col.cancelled")} value={p.cancelled} total={p.total} tone="text-danger" />
        <Stat label={t("clients.col.returned")} value={p.returned} total={p.total} tone="text-warning" />
      </div>
      <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--text-body)]">
        <span>
          {t("clients.col.cod")}: <b className="tabular-nums">{money(p.codLocal, p.currencySymbol)}</b>
        </span>
        <span className="text-[var(--text-muted)]">
          {t("clients.sales", { amount: money(p.salesLocal, p.currencySymbol) })}
        </span>
      </div>
    </div>
  );
}
