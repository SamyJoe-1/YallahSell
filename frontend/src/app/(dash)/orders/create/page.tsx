"use client";

import * as React from "react";
import Link from "next/link";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { Card, Field, INPUT } from "@/components/orders/ui";
import { PhoneField } from "@/components/orders/PhoneField";
import { withWorldCodes } from "@/lib/phone-code";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useOrdersScope } from "@/lib/orders-scope";
import { notify, popup } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  fetchDialCodes,
  fetchCities,
  fetchAreas,
  placeLabel,
  type DialCode,
  type Place,
} from "@/lib/api/geo";
import {
  fetchOrderMarketers,
  TYPE_LABEL,
  type OrderType,
} from "@/lib/api/orders";
import {
  createOrder,
  fetchColdFeeProfile,
  fetchColdMerchant,
  fetchFeeProfiles,
  type FeeProfileOption,
} from "@/lib/api/order-intake";

/**
 * Create one order.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ WHY THIS FORM HAS NO PRODUCTS ON IT
 * ═════════════════════════════════════════════════════════════════════════════
 * An order is created empty and its lines are added on the view page. That is
 * not a gap — the line editor owns four kinds, a merchant-scoped picker, a
 * pricing rule that differs per business, and an eligibility check per kind.
 * Reimplementing any part of that here would be a second copy of the hardest
 * code in the section, and the two would disagree within a month.
 *
 * The order is also born moving NO STOCK, whatever its type. See
 * `order-intake.ts` on the server for why that is a ruling and not an omission.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ WHERE vs WHO — TWO CARDS
 * ═════════════════════════════════════════════════════════════════════════════
 * "Destination" holds everything that decides WHERE the parcel goes — type,
 * merchant, country, city, area, the map pin. "Client" holds WHO receives it —
 * name, phone, street address, national address. The controls themselves are
 * the order view's controls: same `<Field>`, same `INPUT` height, same fused
 * `<PhoneField>`, imported from `components/orders/ui` and not re-styled, so an
 * agent who creates an order and then opens it sees one form in two places.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ THE FEE PROFILE APPEARS AND DISAPPEARS
 * ═════════════════════════════════════════════════════════════════════════════
 * `ck_orders_profile` REFUSES to store a call-center / logistic / full-operation
 * order without one, and `ck_orders_dropship` refuses to store a drop-shipping
 * order WITH one. So the field is not "optional" — it is required or forbidden,
 * and which one depends on the type picked two fields above it. Rendering it
 * always, greyed, would present a disabled required field, which reads as a
 * bug. It is mounted only when it applies, and the list reloads when the type
 * or the country changes because the profiles are scoped to both.
 */

const TYPES: OrderType[] = [
  "drop_shipping",
  "call_center",
  "logistic",
  "full_operation",
];

export default function CreateOrderPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const { base } = useOrdersScope();

  const [type, setType] = React.useState<OrderType>("drop_shipping");
  const [merchantId, setMerchantId] = React.useState("");
  const [merchantLabel, setMerchantLabel] = React.useState("");
  const [countryId, setCountryId] = React.useState("");
  const [feeProfileId, setFeeProfileId] = React.useState("");

  const [clientName, setClientName] = React.useState("");
  const [phoneCode, setPhoneCode] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [cityId, setCityId] = React.useState("");
  const [areaId, setAreaId] = React.useState("");
  const [lat, setLat] = React.useState("");
  const [lng, setLng] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [nationalAddress, setNationalAddress] = React.useState("");

  const [dialCodes, setDialCodes] = React.useState<DialCode[]>([]);
  const [cities, setCities] = React.useState<Place[]>([]);
  const [areas, setAreas] = React.useState<Place[]>([]);
  const [merchants, setMerchants] = React.useState<
    Array<{ id: string; label: string }>
  >([]);
  const [profiles, setProfiles] = React.useState<FeeProfileOption[]>([]);
  const [busy, setBusy] = React.useState(false);

  const phoneCodes = React.useMemo(() => withWorldCodes(dialCodes), [dialCodes]);

  const needsProfile = type !== "drop_shipping";
  const presetProfile = React.useRef("");
  const coldProfileName = React.useRef("");

  /* ── Country list. Reuses the dial-code document: it already carries every
        active country with a prefix, which is exactly the set an order may be
        created in, and asking for a second list would be a second round trip
        for the same rows. ─────────────────────────────────────────────────── */
  React.useEffect(() => {
    fetchDialCodes()
      .then((rows) => {
        setDialCodes(rows);
        // Saudi Arabia is the default market — it is where the volume is, and
        // an agent who has to pick it on every order will eventually not.
        const sa = rows.find((r) => r.phoneCode === "966") ?? rows[0];
        if (sa) {
          setCountryId((c) => c || String(sa.countryId));
          setPhoneCode((p) => p || sa.phoneCode);
        }
      })
      .catch(() => setDialCodes([]));
  }, []);

  /* ── Merchants: server-searched. `merchant` is the default user role, so the
        full list is unbounded and must never be preloaded. ─────────────────── */
  const searchMerchants = React.useCallback((q: string) => {
    fetchOrderMarketers(q)
      .then(setMerchants)
      .catch(() => setMerchants([]));
  }, []);
  React.useEffect(() => searchMerchants(""), [searchMerchants]);

  /* ── Cities follow the country; the dial code follows it too, because the
        country IS the phone's default prefix and leaving +966 selected after
        switching to Kuwait is how a parcel is dispatched to the wrong
        country. ───────────────────────────────────────────────────────────── */
  React.useEffect(() => {
    setCityId("");
    setAreaId("");
    if (!countryId) {
      setCities([]);
      return;
    }
    fetchCities(Number(countryId))
      .then(setCities)
      .catch(() => setCities([]));
    const match = dialCodes.find((d) => String(d.countryId) === countryId);
    if (match) setPhoneCode(match.phoneCode);
  }, [countryId, dialCodes]);

  React.useEffect(() => {
    setAreaId("");
    if (!cityId) {
      setAreas([]);
      return;
    }
    fetchAreas(cityId)
      .then(setAreas)
      .catch(() => setAreas([]));
  }, [cityId]);

  /* ── Fee profiles are scoped to (type, country) — both are in the key, so a
        change to either invalidates the selection rather than sending an id the
        server would refuse. ───────────────────────────────────────────────── */
  React.useEffect(() => {
    setFeeProfileId("");
    if (!countryId) {
      setProfiles([]);
      return;
    }
    // 098: drop-shipping loads only PRIVATE drop-shipping profiles. A country
    // with none returns [] and the optional field below never renders, so the
    // default product looks and behaves exactly as before.
    if (!needsProfile && type !== "drop_shipping") {
      setProfiles([]);
      return;
    }
    fetchFeeProfiles(type, Number(countryId))
      .then((rows) => {
        setProfiles(rows);
        const want = presetProfile.current;
        const hit = want ? rows.find((p) => String(p.id) === want) : undefined;
        if (hit) {
          setFeeProfileId(want);
        } else if (coldProfileName.current) {
          // Cold country switch: same-named profile of the new country.
          const same = rows.find(
            (p) => p.name.trim().toLowerCase() === coldProfileName.current,
          );
          if (same) setFeeProfileId(String(same.id));
        }
        presetProfile.current = "";
      })
      .catch(() => setProfiles([]));
  }, [type, countryId, needsProfile]);

  /* ── Cold Orders preset. Opened from /orders/cold the form arrives already
        scoped: the merchant is the FIRST in-house account (Settings → YallahSell
        Merchants) and the fee profile is the one named by
        NEXT_PUBLIC_COLD_FEE_PROFILE_ID. The profile fixes the order type (a
        profile belongs to one operation), so the type is found by looking the id
        up per type. Everything stays editable; any failure leaves a blank form. */
  const cold = base === "/orders/cold";
  const coldApplied = React.useRef(false);
  React.useEffect(() => {
    if (!cold || coldApplied.current || !countryId) return;
    coldApplied.current = true;
    void (async () => {
      try {
        const m = await fetchColdMerchant();
        if (m) {
          setMerchantId(m.id);
          setMerchantLabel(m.label);
        } else {
          notify.error("No in-house merchant is configured (Settings → YallahSell Merchants).");
        }
      } catch (e) {
        notify.error(friendlyMessage(e).message);
      }
      try {
        const scope = await fetchColdFeeProfile();
        if (!scope) {
          notify.error("Cold fee profile is not set (COLD_FEE_PROFILE_ID) or does not exist.");
          return;
        }
        presetProfile.current = String(scope.id);
        coldProfileName.current = (scope.coldName ?? "Cold Sales").trim().toLowerCase();
        setCountryId(String(scope.countryId));
        setType(scope.operation);
      } catch (e) {
        notify.error(friendlyMessage(e).message);
      }
    })();
  }, [cold, countryId]);

  /** Wipe everything the customer typed, keep the SCOPE they set up. */
  const resetClient = (): void => {
    setClientName("");
    setPhone("");
    // Back to the order country: the last customer's +92 must not stick.
    setPhoneCode(dialCodes.find((d) => String(d.countryId) === countryId)?.phoneCode ?? "");
    setCityId("");
    setAreaId("");
    setLat("");
    setLng("");
    setAddress("");
    setNationalAddress("");
  };

  const submit = async (): Promise<void> => {
    // Client-side checks are a courtesy, not the gate — the server re-validates
    // every one of these and owns the phone entirely.
    if (!clientName.trim()) return void notify.error(t("intake.needName"));
    if (!phone.trim()) return void notify.error(t("intake.needPhone"));
    if (!merchantId) return void notify.error(t("intake.needMerchant"));
    if (!countryId) return void notify.error(t("intake.needCountry"));
    if (needsProfile && !feeProfileId) {
      return void notify.error(t("intake.needProfile"));
    }

    setBusy(true);
    try {
      const created = await createOrder({
        type,
        merchantId,
        countryId: Number(countryId),
        feeProfileId: needsProfile ? Number(feeProfileId) : null,
        dropProfileId:
          !needsProfile && feeProfileId ? Number(feeProfileId) : null,
        clientName: clientName.trim(),
        phoneCode,
        phone: phone.trim(),
        cityId: cityId || null,
        areaId: areaId || null,
        lat: lat.trim() || null,
        lng: lng.trim() || null,
        address: address.trim() || null,
        nationalAddress: nationalAddress.trim() || null,
      });

      // The result IS the next decision, so it gets buttons rather than a toast
      // that vanishes while the agent is still reading the order id.
      const next = await popup.choose({
        type: "success",
        title: t("intake.created"),
        message: t("intake.createdBody", { id: created.id }),
        actions: [
          { key: "view", label: t("intake.viewOrder") },
          { key: "stay", label: t("intake.createAnother"), variant: "outline" },
        ],
      });

      if (next === "view") router.push(`${base}/${created.id}`);
      else resetClient();
    } catch (e) {
      // Identical handling to every other write in the dashboard: the API's
      // friendly sentence plus its traceId, never a raw error.
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  };

  const countryOptions = dialCodes.map((d) => ({
    value: String(d.countryId),
    label: d.nameEn,
  }));

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{t("intake.createTitle")}</h1>
        </div>
        <Link href={base} className="text-sm underline">
          {t("common.cancel")}
        </Link>
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pb-2">
        {/* ── Scope ────────────────────────────────────────────────────── */}
        <Card title={t("intake.sec.destination")} bodyClassName="p-3.5" fill={false}>
          <div className="grid gap-x-3 gap-y-2 sm:grid-cols-2">
            {/* Order type — a searchable select like every other field here,
                not its own card: it is one more fact about the order, and
                putting it first in this grid keeps "what is this order, who is
                it for, where does it ship" reading as one continuous
                question instead of two screens the eye has to reconnect. */}
            <Field label={t("intake.sec.type")} required>
              <Select
                isDisabled={cold}
                placeholder={t("intake.typeQuestion")}
                value={{ value: type, label: TYPE_LABEL[type] }}
                onChange={(o) => o && setType(o.value as OrderType)}
                options={TYPES.map((v) => ({ value: v, label: TYPE_LABEL[v] }))}
                // Frozen once created, but not disabled here — the type is the
                // FIRST thing chosen on a blank form, and an unpickable field
                // at the top of an empty page reads as broken.
                isSearchable
              />
            </Field>

            <Field label={t("field.merchant")} required>
              <Select
                isDisabled={cold}
                placeholder={t("intake.pickMerchant")}
                onInputChange={(q, meta) => {
                  if (meta.action === "input-change") searchMerchants(q);
                }}
                // The label is kept in state beside the id: react-select needs
                // an option object to render the current value, and the option
                // it came from is gone as soon as the search box is retyped.
                value={
                  merchantId ? { value: merchantId, label: merchantLabel } : null
                }
                onChange={(o) => {
                  setMerchantId(o?.value ?? "");
                  setMerchantLabel(o?.label ?? "");
                }}
                options={merchants.map((m) => ({ value: m.id, label: m.label }))}
              />
            </Field>

            <Field label={t("field.country")} required>
              <Select
                placeholder={t("intake.pickCountry")}
                value={
                  countryOptions.find((o) => o.value === countryId) ?? null
                }
                onChange={(o) => setCountryId(o?.value ?? "")}
                options={countryOptions}
              />
            </Field>

            {/* City — optional, scoped to the country above it and disabled
                until one is picked. Searchable (react-select default): the
                per-country list runs to hundreds of rows. Lives here beside
                the country, not in the client block, because it is a fact
                about WHERE the order ships, same as the country. */}
            <Field label={t("field.city")}>
              <Select
                isClearable
                isDisabled={!countryId}
                placeholder={t("orders.pickCity")}
                value={
                  cities
                    .map((c) => ({ value: c.id, label: placeLabel(c) }))
                    .find((o) => o.value === cityId) ?? null
                }
                onChange={(o) => {
                  // Clearing the area with the city is not tidiness: an area
                  // from the previous city routes the parcel to the wrong
                  // district, and the server refuses the pair anyway.
                  setCityId(o?.value ?? "");
                  setAreaId("");
                }}
                options={cities.map((c) => ({
                  value: c.id,
                  label: placeLabel(c),
                }))}
              />
            </Field>

            {/* Area — optional, follows the city above it. Same reasoning as
                the city: it is part of WHERE the order ships, so it sits with
                the destination and not in the client block. */}
            <Field label={t("field.area")}>
              <Select
                isClearable
                isDisabled={!cityId}
                placeholder={
                  cityId ? t("orders.pickArea") : t("orders.pickCityFirst")
                }
                value={
                  areas
                    .map((a) => ({ value: a.id, label: placeLabel(a) }))
                    .find((o) => o.value === areaId) ?? null
                }
                onChange={(o) => setAreaId(o?.value ?? "")}
                options={areas.map((a) => ({
                  value: a.id,
                  label: placeLabel(a),
                }))}
              />
            </Field>

            {/* ONE cell for both coordinates — a single fact, a pin. Two
                full-width rows for two numbers nobody reads apart is wasted
                height. */}
            <Field label={t("field.coordinates")}>
              <div className="flex gap-1.5" dir="ltr">
                <input
                  inputMode="decimal"
                  value={lat}
                  placeholder={t("field.lat")}
                  onChange={(e) => setLat(e.target.value)}
                  className={`${INPUT} tabular-nums`}
                />
                <input
                  inputMode="decimal"
                  value={lng}
                  placeholder={t("field.lng")}
                  onChange={(e) => setLng(e.target.value)}
                  className={`${INPUT} tabular-nums`}
                />
              </div>
            </Field>

            {(needsProfile || profiles.length > 0) && (
              <Field label={t("field.feeProfile")} required={needsProfile}>
                <Select
                  placeholder={t("intake.pickProfile")}
                  isDisabled={cold || !countryId}
                  noOptionsMessage={() => t("intake.noProfiles")}
                  value={
                    profiles
                      .map((p) => ({ value: String(p.id), label: p.name }))
                      .find((o) => o.value === feeProfileId) ?? null
                  }
                  onChange={(o) => setFeeProfileId(o?.value ?? "")}
                  options={profiles.map((p) => ({
                    value: String(p.id),
                    label: p.isPublic ? p.name : `${p.name} (private)`,
                  }))}
                />
                <span className="mt-1 block text-[11px] text-[var(--text-faint)]">
                  {t("intake.profileHint")}
                </span>
              </Field>
            )}
          </div>
        </Card>

        {/* ── Client ───────────────────────────────────────────────────── */}
        <Card title={t("intake.sec.client")} bodyClassName="p-3.5" fill={false}>
          <div className="grid gap-x-3 gap-y-2 sm:grid-cols-2">
            <Field label={t("field.name")} required>
              <input
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                maxLength={120}
                className={INPUT}
              />
            </Field>

            {/* ONE control, two values — see PhoneField for why they are fused. */}
            <Field label={t("field.phone")} required>
              <PhoneField
                code={phoneCode}
                phone={phone}
                codes={phoneCodes}
                showCountryName
                onCodeChange={setPhoneCode}
                onPhoneChange={setPhone}
              />
            </Field>

            <Field label={t("field.address")}>
              <input
                value={address}
                maxLength={500}
                onChange={(e) => setAddress(e.target.value)}
                className={INPUT}
              />
            </Field>

            <Field label={t("field.nationalAddress")}>
              <input
                value={nationalAddress}
                maxLength={190}
                onChange={(e) => setNationalAddress(e.target.value)}
                className={INPUT}
              />
            </Field>
          </div>
        </Card>
      </div>

      <footer className="flex items-center justify-end gap-3 border-t border-[var(--border)] pt-4">
        <Button
          size="sm"
          variant="primary"
          onClick={() => void submit()}
          disabled={busy}
        >
          {busy && <Spinner />}
          {t("act.createOrder")}
        </Button>
      </footer>
    </div>
  );
}
