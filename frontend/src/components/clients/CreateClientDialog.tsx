"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Field, INPUT } from "@/components/orders/ui";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import {
  fetchAreas,
  fetchCities,
  fetchDialCodes,
  placeLabel,
  type DialCode,
  type Place,
} from "@/lib/api/geo";
import { createClient } from "@/lib/api/clients";

type Opt = { value: string; label: string };

/** Create one client: name, phone, country required; the rest optional. */
export function CreateClientDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t, locale } = useI18n();
  const [countries, setCountries] = React.useState<DialCode[]>([]);
  const [cities, setCities] = React.useState<Place[]>([]);
  const [areas, setAreas] = React.useState<Place[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [countryId, setCountryId] = React.useState<number | null>(null);
  const [cityId, setCityId] = React.useState<string | null>(null);
  const [areaId, setAreaId] = React.useState<string | null>(null);
  const [address, setAddress] = React.useState("");
  const [note, setNote] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    setName("");
    setPhone("");
    setCountryId(null);
    setCityId(null);
    setAreaId(null);
    setAddress("");
    setNote("");
    fetchDialCodes()
      .then(setCountries)
      .catch(() => undefined);
  }, [open]);

  React.useEffect(() => {
    setCityId(null);
    setAreaId(null);
    setCities([]);
    if (countryId == null) return;
    fetchCities(countryId)
      .then(setCities)
      .catch(() => undefined);
  }, [countryId]);

  React.useEffect(() => {
    setAreaId(null);
    setAreas([]);
    if (!cityId) return;
    fetchAreas(cityId)
      .then(setAreas)
      .catch(() => undefined);
  }, [cityId]);

  const countryOpts: Opt[] = countries.map((c) => ({
    value: String(c.countryId),
    label: `${locale === "ar" ? c.nameAr : c.nameEn} (+${c.phoneCode})`,
  }));
  const placeOpts = (list: Place[]): Opt[] => list.map((p) => ({ value: p.id, label: placeLabel(p) }));
  const valid = name.trim() !== "" && phone.trim() !== "" && countryId != null;

  const submit = (): void => {
    if (!valid || countryId == null) return;
    setBusy(true);
    createClient({ name: name.trim(), phone: phone.trim(), countryId, cityId, areaId, address, note })
      .then(() => {
        notify.success(t("clients.created"));
        onDone();
        onClose();
      })
      .catch((e: Error) => notify.error(e.message))
      .finally(() => setBusy(false));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="md"
      title={t("act.createClient")}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" onClick={submit} disabled={busy || !valid} loading={busy}>
            {t("act.createClient")}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2.5">
          <Field label={t("clients.f.name")} required>
            <input className={INPUT} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label={t("clients.f.phone")} required>
            <input
              className={INPUT}
              dir="ltr"
              value={phone}
              maxLength={40}
              onChange={(e) => setPhone(e.target.value)}
            />
          </Field>
        </div>
        <Field label={t("clients.f.country")} required>
          <Select
            isSearchable
            value={countryOpts.find((o) => o.value === String(countryId)) ?? null}
            onChange={(o) => setCountryId((o as Opt | null) ? Number((o as Opt).value) : null)}
            options={countryOpts}
          />
        </Field>
        <div className="grid grid-cols-2 gap-2.5">
          <Field label={t("clients.f.city")}>
            <Select
              isClearable
              isSearchable
              isDisabled={cities.length === 0}
              value={placeOpts(cities).find((o) => o.value === cityId) ?? null}
              onChange={(o) => setCityId((o as Opt | null)?.value ?? null)}
              options={placeOpts(cities)}
            />
          </Field>
          <Field label={t("clients.f.area")}>
            <Select
              isClearable
              isSearchable
              isDisabled={areas.length === 0}
              value={placeOpts(areas).find((o) => o.value === areaId) ?? null}
              onChange={(o) => setAreaId((o as Opt | null)?.value ?? null)}
              options={placeOpts(areas)}
            />
          </Field>
        </div>
        <Field label={t("clients.f.address")}>
          <input className={INPUT} value={address} maxLength={500} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <Field label={t("clients.f.note")}>
          <input className={INPUT} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
