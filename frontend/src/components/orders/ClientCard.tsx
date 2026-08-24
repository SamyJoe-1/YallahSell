"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Pill } from "@/components/table/cells";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { Card, CardButton } from "./ui";
import { PhoneField } from "./PhoneField";
import {
  fetchAreas,
  fetchCities,
  fetchDialCodes,
  placeLabel,
  type DialCode,
  type Place,
} from "@/lib/api/geo";
import { updateOrderClient, type OrderDetail } from "@/lib/api/orders";

/**
 * Client information.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ALWAYS A FORM. READ-ONLY IS A STATE OF THE FORM, NOT A SECOND COMPONENT
 * ═════════════════════════════════════════════════════════════════════════════
 * The fields are the same fields whether or not this order can be edited, and
 * the two-component version (a "view card" and an "edit card") is how the two
 * drift until a field exists in one and not the other. Here the inputs simply
 * go `disabled`, driven by `order.can.editClient` — which the SERVER computed
 * from the permission AND the status.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE PHONE FIELD IS A PASTE TARGET, AND IT IS TREATED AS ONE
 * ═════════════════════════════════════════════════════════════════════════════
 * Agents paste out of WhatsApp. What lands is "+966 50 123 4567",
 * "00966501234567", "0501234567" or Arabic-Indic digits — the same telephone,
 * six ways. This component does NOT try to be clever about that: it sends the
 * two fields as typed and the SERVER normalises them, because
 * `clients.phone_e164` is unique and that constraint is only worth anything if
 * exactly one code path produces the value.
 *
 * What it DOES do locally is the obvious courtesy: when the pasted text clearly
 * carries a country code we know, the code picker moves to it so the agent sees
 * their paste understood. That is a display nicety, and the server decides
 * again regardless.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * COUNTRY IS FIXED. CITY AND AREA CASCADE
 * ═════════════════════════════════════════════════════════════════════════════
 * One order is one country — its delivery fee, its stock pool and its product
 * eligibility are all scoped to it, so the field is displayed and never edited.
 * Cities load for that country; areas load only once a city is chosen, because
 * the areas table is 5k rows and "all areas" is a question nobody asks.
 *
 * Changing the city CLEARS the area. An area from the previous city is not a
 * stale label, it is an address that routes a parcel to the wrong district.
 */

/**
 * The form's fields, and ONLY the form's fields.
 *
 * There is no alternate phone and no email here. The order carries columns for
 * both — a webhook payload may bring them — and the save below passes whatever
 * is stored straight back through, so nothing is destroyed. They are simply not
 * part of this form: an agent works one number and one address, and every extra
 * box on the densest screen in the dashboard pushes the address further down.
 */
interface FormState {
  name: string;
  phoneCode: string;
  phone: string;
  cityId: string;
  areaId: string;
  nationalAddress: string;
  address: string;
  lat: string;
  lng: string;
  note: string;
  extra: Array<{ key: string; value: string }>;
}

function initial(order: OrderDetail): FormState {
  return {
    name: order.clientName,
    phoneCode: order.clientPhoneCode,
    phone: order.clientPhone,
    cityId: order.clientCity?.id ?? "",
    areaId: order.clientArea?.id ?? "",
    nationalAddress: order.clientNationalAddress ?? "",
    address: order.clientAddress ?? "",
    lat: order.clientLat ?? "",
    lng: order.clientLng ?? "",
    note: order.clientNote ?? "",
    extra: order.extra.map((e) => ({ ...e })),
  };
}

export function ClientCard({
  order,
  onSaved,
}: {
  order: OrderDetail;
  onSaved: () => Promise<void> | void;
}) {
  const { t } = useI18n();
  const editable = order.can.editClient;

  const [form, setForm] = React.useState<FormState>(() => initial(order));
  const [dialCodes, setDialCodes] = React.useState<DialCode[]>([]);
  const [cities, setCities] = React.useState<Place[]>([]);
  const [areas, setAreas] = React.useState<Place[]>([]);
  const [busy, setBusy] = React.useState(false);

  // NOTE there is no "re-seed from props" effect. The page renders this
  // component with a `key` derived from the saved client state, so a refetch
  // that actually CHANGED the client remounts the form with fresh values —
  // while an unrelated refetch (a status move, a new call) leaves what the
  // agent is typing alone. An effect doing the same job has to guess which of
  // those two happened, and the guess is what stomps on half-typed input.
  React.useEffect(() => {
    fetchDialCodes().then(setDialCodes).catch(() => setDialCodes([]));
  }, []);

  React.useEffect(() => {
    fetchCities(order.countryId).then(setCities).catch(() => setCities([]));
  }, [order.countryId]);

  React.useEffect(() => {
    // No city, no request — and no need to clear the previous list either: the
    // options below read `areaOptions`, which is empty whenever no city is
    // selected. Clearing state here would be a synchronous setState in an
    // effect for a value the render can already derive.
    if (!form.cityId) return;
    fetchAreas(form.cityId).then(setAreas).catch(() => setAreas([]));
  }, [form.cityId]);

  /** Areas only ever belong to the SELECTED city. */
  const areaOptions = form.cityId ? areas : [];

  const set = <K extends keyof FormState>(k: K, v: FormState[K]): void =>
    setForm((f) => ({ ...f, [k]: v }));

  /**
   * ▲ THE PHONE BOX HOLDS THE SUBSCRIBER NUMBER. DIGITS. NOTHING ELSE.
   *
   * Not a preference — a rule, and it is enforced on every keystroke rather
   * than trusted. The country code has its own control beside it, so a '+', a
   * space, a dash or a pasted country code appearing in the number box means
   * the same telephone is about to be stored two different ways.
   *
   * So this does three things, in order:
   *
   *   1. Discards every non-digit. Punctuation can never reach the field, which
   *      is why "+966 55 …" cannot render inside it even mid-paste.
   *   2. Drops an international '00' prefix.
   *   3. MOVES a leading country code out of the number and into the picker, so
   *      pasting a Kuwaiti number into a Saudi order selects Kuwait instead of
   *      silently mislabelling it. The remainder must be at least 7 digits —
   *      otherwise a local number that happens to start with a code's digits
   *      would be eaten a character at a time while it is still being typed.
   *   4. Strips the national trunk zero: 0501234567 and 501234567 are one
   *      number, and only one of them can be the stored one.
   *
   * The server normalises again on save regardless — `clients.phone_e164` is
   * unique, and that constraint is only worth anything if ONE code path decides
   * the value. This is the display half of the same rule.
   */
  const onPhoneChange = (raw: string): void => {
    const intl = /^\s*(\+|00)/.test(raw);
    let digits = raw.replace(/\D/g, "");
    if (intl) digits = digits.replace(/^0+/, "");

    // Longest prefix first: 966 must be tried before a shorter code could
    // shadow it.
    const codes = [...dialCodes]
      .map((d) => d.phoneCode)
      .sort((a, b) => b.length - a.length);

    for (const code of codes) {
      if (digits.startsWith(code) && digits.length - code.length >= 7) {
        setForm((f) => ({
          ...f,
          phoneCode: code,
          phone: digits.slice(code.length).replace(/^0+/, ""),
        }));
        return;
      }
    }

    // No code to extract. Keep the digits, minus the trunk zero — but only once
    // there is something after it, so typing a leading 0 is not swallowed
    // before the next character arrives.
    set("phone", digits.length > 1 ? digits.replace(/^0+/, "") : digits);
  };

  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await updateOrderClient({
        orderId: order.id,
        name: form.name,
        phoneCode: form.phoneCode,
        phone: form.phone,
        // Passed through UNCHANGED, not dropped: these columns are not on the
        // form, and sending null would wipe whatever the source store sent us.
        phoneAlt: order.clientPhoneAlt,
        email: order.clientEmail,
        cityId: form.cityId || null,
        areaId: form.areaId || null,
        nationalAddress: form.nationalAddress,
        address: form.address,
        lat: form.lat,
        lng: form.lng,
        note: form.note,
        extra: form.extra.filter((e) => e.key.trim() !== ""),
      });
      notify.success(t("orders.clientSaved"));
      await onSaved();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const dirty = JSON.stringify(form) !== JSON.stringify(initial(order));

  return (
    <Card
      title={t("orders.client")}
      actions={
        editable ? (
          <Button
            size="sm"
            onClick={() => void save()}
            loading={busy}
            disabled={!dirty}
          >
            {t("common.save")}
          </Button>
        ) : (
          <Pill tone="warning" title={t("orders.itemsLockedHint")}>
            {t("orders.readOnly")}
          </Pill>
        )
      }
      bodyClassName="p-3.5"
    >
      <div className="grid gap-x-3 gap-y-2 sm:grid-cols-2">
        <Field label={t("field.name")} required>
          <input
            value={form.name}
            disabled={!editable}
            onChange={(e) => set("name", e.target.value)}
            className={INPUT}
          />
        </Field>

        {/* ONE control, two values — see PhoneField for why they are fused. */}
        <Field label={t("field.phone")} required>
          <PhoneField
            code={form.phoneCode}
            phone={form.phone}
            codes={dialCodes}
            disabled={!editable}
            onCodeChange={(c) => set("phoneCode", c)}
            onPhoneChange={onPhoneChange}
          />
        </Field>

        {/* Country is displayed, never edited — see the header comment. */}
        <Field label={t("field.country")}>
          <div
            className={`${INPUT} flex items-center bg-[var(--surface-muted)] text-[var(--text-muted)]`}
          >
            {order.currencyCode} · #{order.countryId}
          </div>
        </Field>

        <Field label={t("field.city")} required>
          <Select
            isDisabled={!editable}
            isClearable
            placeholder={t("orders.pickCity")}
            value={
              form.cityId
                ? {
                    value: form.cityId,
                    label:
                      cities.find((c) => c.id === form.cityId)?.nameEn ??
                      order.clientCity?.nameEn ??
                      "",
                  }
                : null
            }
            onChange={(o) =>
              // Clearing the area with the city is not tidiness: an area from
              // the previous city routes the parcel to the wrong district.
              setForm((f) => ({ ...f, cityId: o?.value ?? "", areaId: "" }))
            }
            options={cities.map((c) => ({ value: c.id, label: placeLabel(c) }))}
          />
        </Field>

        <Field label={t("field.area")}>
          <Select
            isDisabled={!editable || !form.cityId}
            isClearable
            placeholder={
              form.cityId ? t("orders.pickArea") : t("orders.pickCityFirst")
            }
            value={
              form.areaId
                ? {
                    value: form.areaId,
                    label:
                      areaOptions.find((a) => a.id === form.areaId)?.nameEn ??
                      order.clientArea?.nameEn ??
                      "",
                  }
                : null
            }
            onChange={(o) => set("areaId", o?.value ?? "")}
            options={areaOptions.map((a) => ({
              value: a.id,
              label: placeLabel(a),
            }))}
          />
        </Field>

        <Field label={t("field.nationalAddress")}>
          <input
            value={form.nationalAddress}
            disabled={!editable}
            onChange={(e) => set("nationalAddress", e.target.value)}
            className={INPUT}
          />
        </Field>

        {/* ONE cell for both coordinates. They are a single fact — a pin — and
            two full-width rows for two numbers nobody reads individually pushed
            the address off the visible part of the card. */}
        <Field label={t("field.coordinates")}>
          <div className="flex gap-1.5" dir="ltr">
            <input
              inputMode="decimal"
              value={form.lat}
              disabled={!editable}
              placeholder={t("field.lat")}
              onChange={(e) => set("lat", e.target.value)}
              className={`${INPUT} tabular-nums`}
            />
            <input
              inputMode="decimal"
              value={form.lng}
              disabled={!editable}
              placeholder={t("field.lng")}
              onChange={(e) => set("lng", e.target.value)}
              className={`${INPUT} tabular-nums`}
            />
          </div>
        </Field>

        {/* One line, not a textarea. A note here is "ring before 5pm", not a
            paragraph — and a two-row box invites one. */}
        <Field label={t("field.note")}>
          <input
            value={form.note}
            disabled={!editable}
            maxLength={1000}
            onChange={(e) => set("note", e.target.value)}
            className={INPUT}
          />
        </Field>

        <div className="sm:col-span-2">
          <Field label={t("field.address")} required>
            <textarea
              rows={2}
              value={form.address}
              disabled={!editable}
              onChange={(e) => set("address", e.target.value)}
              className={`${INPUT} h-auto py-1.5 leading-snug`}
            />
          </Field>
        </div>
      </div>

      <SourceBlock order={order} />

      <ExtraFields
        rows={form.extra}
        editable={editable}
        onChange={(rows) => set("extra", rows)}
      />
    </Card>
  );
}

/**
 * Where the order came from.
 *
 * Both fields are frequently absent — an order created in-house has neither —
 * so the whole block disappears rather than rendering two permanent "—" rows
 * that every agent has to learn to ignore.
 */
function SourceBlock({ order }: { order: OrderDetail }) {
  const { t } = useI18n();
  if (!order.store && !order.externalRef) return null;

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-x-6 gap-y-1.5 border-t border-[var(--border)] pt-2 text-sm">
      {order.store && (
        <span className="flex items-center gap-2">
          <span className="text-xs text-[var(--text-muted)]">
            {t("orders.store")}
          </span>
          {order.store.url ? (
            <a
              href={order.store.url}
              target="_blank"
              // noreferrer as well as noopener: the destination is a URL a
              // MERCHANT controls, and it should not learn which dashboard page
              // linked to it.
              rel="noopener noreferrer"
              className="font-medium text-primary-600 hover:underline dark:text-primary-300"
            >
              {order.store.label}
            </a>
          ) : (
            <span className="font-medium">{order.store.label}</span>
          )}
          <Pill tone="info">{order.store.platform}</Pill>
        </span>
      )}
      {order.externalRef && (
        <span className="flex items-center gap-2">
          <span className="text-xs text-[var(--text-muted)]">
            {t("orders.externalRef")}
          </span>
          <Pill>{order.externalRef}</Pill>
        </span>
      )}
    </div>
  );
}

/**
 * The dynamic "extra" block — arbitrary key/value pairs stored as one JSON
 * column.
 *
 * COLLAPSED BY DEFAULT, and it stays collapsed unless there is something in it.
 * This is data we touch a few times a year; giving it permanent vertical space
 * on the densest screen in the dashboard would push the address below the fold
 * to serve a field nobody opens.
 */
function ExtraFields({
  rows,
  editable,
  onChange,
}: {
  rows: Array<{ key: string; value: string }>;
  editable: boolean;
  onChange: (rows: Array<{ key: string; value: string }>) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);

  return (
    <div className="mt-2.5 border-t border-[var(--border)] pt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)]"
      >
        <svg
          viewBox="0 0 24 24"
          className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-90" : ""}`}
          fill="none"
          aria-hidden="true"
        >
          <path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="2.5" />
        </svg>
        {t("orders.extraFields")}
        {rows.length > 0 && <Pill tone="info">{rows.length}</Pill>}
      </button>

      {open && (
        <div className="mt-2 space-y-1.5">
          {rows.map((row, idx) => (
            <div key={idx} className="flex gap-2">
              <input
                value={row.key}
                disabled={!editable}
                placeholder={t("orders.extraKey")}
                onChange={(e) => {
                  const next = [...rows];
                  next[idx] = { ...row, key: e.target.value };
                  onChange(next);
                }}
                className={`${INPUT} sm:w-52`}
              />
              <input
                value={row.value}
                disabled={!editable}
                placeholder={t("orders.extraValue")}
                onChange={(e) => {
                  const next = [...rows];
                  next[idx] = { ...row, value: e.target.value };
                  onChange(next);
                }}
                className={INPUT}
              />
              {editable && (
                <CardButton
                  tone="muted"
                  onClick={() => onChange(rows.filter((_, i) => i !== idx))}
                >
                  ×
                </CardButton>
              )}
            </div>
          ))}
          {editable && (
            <CardButton
              tone="muted"
              onClick={() => onChange([...rows, { key: "", value: "" }])}
            >
              {t("orders.extraAdd")}
            </CardButton>
          )}
          {rows.length === 0 && !editable && (
            <p className="text-xs text-[var(--text-muted)]">
              {t("orders.extraEmpty")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * 36px, not the 44px the rest of the dashboard uses.
 *
 * This card carries nine fields beside a six-tile Totals card, and the two have
 * to end flush in the same grid row. Four pixels a row over five rows plus the
 * tighter gaps below is what closes that difference — without dropping a field
 * or shrinking the text, both of which would cost the agent something real.
 */
const INPUT =
  "h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm text-[var(--text)] outline-none transition focus:border-primary-500 focus:ring-2 focus:ring-[var(--ring)]/30 disabled:cursor-not-allowed disabled:bg-[var(--surface-muted)] disabled:text-[var(--text-muted)]";

/**
 * A labelled field.
 *
 * REQUIRED is marked, optional is not. The inverse — tagging every optional
 * field with the word "optional" — is what this used to do, and on a form where
 * most fields are optional it prints the same word six times and buries the two
 * that actually matter. An asterisk on the two is one glyph and one meaning.
 */
function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-0.5 flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
        {label}
        {required && (
          <span aria-hidden="true" className="text-danger">
            *
          </span>
        )}
      </span>
      {children}
    </label>
  );
}
