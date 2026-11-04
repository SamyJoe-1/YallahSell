"use client";

import * as React from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Switch } from "@/components/ui/Switch";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchCountryPicks, type CountryPick } from "@/lib/api/geo";
import { setStoreProtection, type StoreSettings } from "@/lib/api/landing";
import { Panel, SaveBar } from "./hub-ui";

/**
 * 104 — My Store → Settings → Protection.
 *   • Landing-page mode: each product opens as its own one-page landing page
 *     (order form on the page, no cart). Off = the normal store with cart.
 *   • Allowed countries: visitors from anywhere else see "Not found". Empty =
 *     open to everyone.
 * Merchant for his own store; staff for any store (same mutation, `ownerFor`).
 */
export function ProtectionPanel({
  s,
  merchantId,
  onSaved,
}: {
  s: StoreSettings;
  merchantId?: string;
  onSaved: (s: StoreSettings) => void;
}) {
  const { t, locale } = useI18n();
  const [landing, setLanding] = React.useState(Boolean(s.landingMode));
  const [allowed, setAllowed] = React.useState<string[]>(s.allowedCountries ?? []);
  const [countries, setCountries] = React.useState<CountryPick[]>([]);
  const [q, setQ] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const dirty =
    landing !== Boolean(s.landingMode) ||
    [...allowed].sort().join() !== [...(s.allowedCountries ?? [])].sort().join();

  React.useEffect(() => {
    fetchCountryPicks().then(setCountries).catch(() => setCountries([]));
  }, []);

  const name = (c: CountryPick) => (locale === "ar" ? c.nameAr : c.nameEn);
  const byCode = new Map(countries.map((c) => [c.code.toUpperCase(), c]));
  const needle = q.trim().toLowerCase();
  const options = countries.filter(
    (c) =>
      !allowed.includes(c.code.toUpperCase()) &&
      (!needle || name(c).toLowerCase().includes(needle) || c.code.toLowerCase() === needle),
  );

  const save = async () => {
    setBusy(true);
    try {
      const next = await setStoreProtection({ merchantId, landingMode: landing, allowedCountries: allowed });
      notify.success(t("store.saved"));
      onSaved(next);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Panel title={t("hub.prot.landingTitle")} hint={t("hub.prot.landingHint")}>
        <label className="flex items-center justify-between gap-3">
          <span className="text-sm">{landing ? t("hub.prot.landingOn") : t("hub.prot.landingOff")}</span>
          <Switch checked={landing} onCheckedChange={setLanding} aria-label={t("hub.prot.landingTitle")} />
        </label>
      </Panel>

      <Panel title={t("hub.prot.countriesTitle")} hint={t("hub.prot.countriesHint")}>
        <div className="flex flex-wrap gap-2">
          {allowed.length === 0 ? (
            <span className="text-sm text-[var(--text-muted)]">{t("hub.prot.countriesAll")}</span>
          ) : (
            allowed.map((code) => (
              <span
                key={code}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1 text-sm"
              >
                {byCode.get(code) ? name(byCode.get(code)!) : code}
                <button
                  type="button"
                  aria-label={t("hub.prot.remove")}
                  onClick={() => setAllowed((a) => a.filter((x) => x !== code))}
                  className="opacity-60 hover:opacity-100"
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ))
          )}
        </div>
        <div className="mt-3">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("hub.prot.search")} />
          {needle || allowed.length === 0 ? (
            <ul className="mt-2 max-h-56 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)]">
              {options.slice(0, 50).map((c) => (
                <li key={c.code}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between px-3 py-2 text-start text-sm hover:bg-[var(--surface-muted)]"
                    onClick={() => {
                      setAllowed((a) => [...a, c.code.toUpperCase()]);
                      setQ("");
                    }}
                  >
                    <span>{name(c)}</span>
                    <span className="font-mono text-xs text-[var(--text-muted)]">{c.code.toUpperCase()}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </Panel>

      <SaveBar dirty={dirty}>
        <Button size="sm" loading={busy} disabled={!dirty} onClick={() => void save()}>
          {t("store.save")}
        </Button>
      </SaveBar>
    </div>
  );
}
