"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Field } from "@/components/orders/ui";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/cn";
import {
  fetchCancelReasons,
  fetchOrderAgents,
  fetchOrderMarketers,
  TYPE_LABEL,
  type OrderAgentOption,
  type OrderMarketerOption,
} from "@/lib/api/orders";
import { fetchFeeProfiles, type FeeProfileOption } from "@/lib/api/order-intake";
import {
  createClientOrder,
  fetchClientOrderDefaults,
  type ClientOrderOutcome,
  type ClientOrderType,
} from "@/lib/api/clients";

/** `logistic` is deliberately absent: it is never created from a call. */
const TYPES: ClientOrderType[] = ["drop_shipping", "call_center", "full_operation"];
const OUTCOMES: ClientOrderOutcome[] = ["processing", "no_answer", "cancelled"];

type Opt = { value: string; label: string };

/**
 * Create Order from a client row.
 *
 * Small on purpose: merchant (default = the merchant of the client's latest
 * order) and agent on one line, type and profile on the next, then the outcome
 * of the call. Processing / No Answer / Cancelled — "Confirmed" is not offered
 * because a new order has no products or price yet (the server's confirm rule
 * refuses that); the agent adds lines on the order page and confirms there.
 */
export function CreateClientOrderDialog({
  client,
  onClose,
  onDone,
}: {
  client: { id: string; name: string; countryId: number | null } | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const open = client !== null;

  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [merchant, setMerchant] = React.useState<Opt | null>(null);
  const [merchantOpts, setMerchantOpts] = React.useState<OrderMarketerOption[]>([]);
  const [type, setType] = React.useState<ClientOrderType>("call_center");
  const [profiles, setProfiles] = React.useState<FeeProfileOption[]>([]);
  const [profileId, setProfileId] = React.useState<number | null>(null);
  const [agents, setAgents] = React.useState<OrderAgentOption[]>([]);
  const [agentId, setAgentId] = React.useState<string>("");
  const [outcome, setOutcome] = React.useState<ClientOrderOutcome>("processing");
  const [reasons, setReasons] = React.useState<Array<{ id: number; content: string }>>([]);
  const [reasonId, setReasonId] = React.useState<number | null>(null);
  const [countryId, setCountryId] = React.useState<number | null>(null);

  // Open → load defaults + the small reference lists, once per open.
  React.useEffect(() => {
    if (!client) return;
    let cancelled = false;
    setLoading(true);
    setMerchant(null);
    setProfileId(null);
    setAgentId("");
    setOutcome("processing");
    setReasonId(null);
    Promise.all([
      fetchClientOrderDefaults(client.id),
      fetchOrderMarketers("", 20).catch(() => []),
      fetchOrderAgents().catch(() => []),
      fetchCancelReasons().catch(() => []),
    ])
      .then(([d, m, a, r]) => {
        if (cancelled) return;
        setCountryId(d.countryId ?? client.countryId);
        if (d.merchantId) {
          setMerchant({ value: d.merchantId, label: d.merchantName ?? `#${d.merchantId}` });
        }
        setType(d.type ?? "call_center");
        setProfileId(d.profileId);
        setMerchantOpts(m);
        setAgents(a);
        setReasons(r);
      })
      .catch((e: Error) => !cancelled && notify.error(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [client]);

  // Profiles follow (type, country). A previously chosen profile that does not
  // exist for the new type is dropped, never sent.
  React.useEffect(() => {
    if (!open || countryId == null) return;
    let cancelled = false;
    fetchFeeProfiles(type, countryId)
      .then((list) => {
        if (cancelled) return;
        setProfiles(list);
        setProfileId((cur) => (cur != null && list.some((p) => p.id === cur) ? cur : null));
      })
      .catch(() => !cancelled && setProfiles([]));
    return () => {
      cancelled = true;
    };
  }, [open, type, countryId]);

  const searchTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const onMerchantSearch = (q: string): void => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      fetchOrderMarketers(q, 20)
        .then(setMerchantOpts)
        .catch(() => undefined);
    }, 250);
  };

  // call_center / full_operation orders need a profile whenever one exists.
  const needsProfile = type !== "drop_shipping" && profiles.length > 0;
  const valid =
    !!merchant &&
    (!needsProfile || profileId != null) &&
    (outcome !== "cancelled" || reasonId != null);

  const submit = (): void => {
    if (!client || !merchant || !valid) return;
    setBusy(true);
    createClientOrder({
      clientId: client.id,
      merchantId: merchant.value,
      type,
      profileId,
      agentId: agentId || null,
      outcome,
      cancelReasonId: outcome === "cancelled" ? reasonId : null,
    })
      .then((r) => {
        notify.success(t("clients.orderCreated", { id: r.orderId }));
        onDone();
        onClose();
      })
      .catch((e: Error) => notify.error(e.message))
      .finally(() => setBusy(false));
  };

  const agentOptions: Opt[] = [
    { value: "", label: t("clients.me") },
    ...agents.map((a) => ({ value: a.id, label: a.label })),
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      loading={loading}
      size="md"
      title={`${t("clients.createOrder")} · ${client?.name ?? ""}`}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" onClick={submit} disabled={busy || !valid} loading={busy}>
            {t("clients.createOrder")}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2.5">
          <Field label={t("clients.f.merchant")} required>
            <Select
              isSearchable
              value={merchant}
              onChange={(o) => setMerchant((o as Opt | null) ?? null)}
              onInputChange={(q) => onMerchantSearch(q)}
              filterOption={null}
              options={merchantOpts.map((m) => ({ value: m.id, label: m.label }))}
            />
          </Field>
          <Field label={t("clients.f.agent")}>
            <Select
              isSearchable
              value={agentOptions.find((a) => a.value === agentId) ?? agentOptions[0]}
              onChange={(o) => setAgentId((o as Opt | null)?.value ?? "")}
              options={agentOptions}
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <Field label={t("clients.f.type")} required>
            <Select
              value={{ value: type, label: TYPE_LABEL[type] }}
              onChange={(o) => setType(((o as Opt | null)?.value ?? type) as ClientOrderType)}
              options={TYPES.map((x) => ({ value: x, label: TYPE_LABEL[x] }))}
            />
          </Field>
          <Field label={t("clients.f.profile")} required={needsProfile}>
            <Select
              isClearable
              isDisabled={profiles.length === 0}
              value={
                profileId != null
                  ? (() => {
                      const p = profiles.find((x) => x.id === profileId);
                      return p ? { value: String(p.id), label: profileLabel(p, t) } : null;
                    })()
                  : null
              }
              onChange={(o) => setProfileId((o as Opt | null) ? Number((o as Opt).value) : null)}
              options={profiles.map((p) => ({ value: String(p.id), label: profileLabel(p, t) }))}
            />
          </Field>
        </div>

        <div className="flex gap-2">
          {OUTCOMES.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => setOutcome(o)}
              className={cn(
                "h-9 flex-1 rounded-[var(--radius-md)] border text-sm font-medium transition",
                outcome === o
                  ? o === "cancelled"
                    ? "border-danger bg-danger/10 text-danger"
                    : o === "no_answer"
                      ? "border-warning bg-warning/10 text-warning"
                      : "border-primary-500 bg-primary-500/10 text-primary-600"
                  : "border-[var(--border)] text-[var(--text-body)] hover:bg-[var(--surface-muted)]",
              )}
            >
              {t(`clients.o.${o}` as const)}
            </button>
          ))}
        </div>

        {outcome === "cancelled" && (
          <Field label={t("clients.f.reason")} required>
            <Select
              isSearchable
              value={
                reasonId != null
                  ? { value: String(reasonId), label: reasons.find((r) => r.id === reasonId)?.content ?? "" }
                  : null
              }
              onChange={(o) => setReasonId((o as Opt | null) ? Number((o as Opt).value) : null)}
              options={reasons.map((r) => ({ value: String(r.id), label: r.content }))}
            />
          </Field>
        )}
      </div>
    </Modal>
  );
}

function profileLabel(
  p: FeeProfileOption,
  t: (k: "clients.public" | "clients.private") => string,
): string {
  return `${p.name} · ${p.isPublic ? t("clients.public") : t("clients.private")}`;
}
