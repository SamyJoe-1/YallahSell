"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { SearchSelectField, TextField } from "@/components/form/Field";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { fetchCountryPicks, type CountryPick } from "@/lib/api/geo";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  connectLightfunnels,
  fetchIntegrationFeeProfiles,
  type IntegrationMarket,
} from "@/lib/api/integrations";
import type { ProfileFeePick } from "@/lib/api/finance";
import {
  clearLightfunnelsGrant,
  pendingLightfunnelsGrant,
} from "@/lib/lightfunnelsGrant";
import { fetchOrderMarketers } from "@/lib/api/orders";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { PlatformLogo } from "./PlatformLogo";
import { ProductScopePicker } from "./ProductScopePicker";

/**
 * The one-screen setup that finishes a Lightfunnels install (136).
 *
 * Reached from the install redirect. The app has already been
 * approved inside Lightfunnels; all that is left is what an order needs and the install
 * cannot know: which country, which market, which of our products this store may sell. The price
 * list is not a choice here — it is the country's standard one for the market, same as the wizard
 * forces for a merchant.
 */
export function LightfunnelsSetup() {
  const { locale } = useI18n();
  const router = useAppRouter();
  const me = useDashboardUser();
  // Same rule as the wizard: staff and agencies name the merchant the store belongs to.
  const picksMerchant = (me?.permissions ?? []).some(
    (p) => p === "integrations.viewAll" || p === "integrations.viewAgency",
  );
  const [userId, setUserId] = React.useState("");
  const [merchantLabel, setMerchantLabel] = React.useState("");
  const [merchants, setMerchants] = React.useState<{ id: string; label: string }[]>([]);
  const searchMerchants = React.useCallback((q: string) => {
    fetchOrderMarketers(q, 50)
      .then(setMerchants)
      .catch(() => setMerchants([]));
  }, []);
  React.useEffect(() => {
    if (picksMerchant) searchMerchants("");
  }, [picksMerchant, searchMerchants]);

  const [grant, setGrant] = React.useState<string | null | undefined>(undefined);
  const [storeName, setStoreName] = React.useState("Lightfunnels");
  const [countries, setCountries] = React.useState<CountryPick[]>([]);
  const [countryId, setCountryId] = React.useState("");
  const [market, setMarket] = React.useState<IntegrationMarket>("dropshipping");
  const [skuIds, setSkuIds] = React.useState<string[]>([]);
  const [specific, setSpecific] = React.useState(false);
  const [profiles, setProfiles] = React.useState<{ scope: string; rows: ProfileFeePick[] }>({
    scope: "",
    rows: [],
  });
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    setGrant(pendingLightfunnelsGrant());
    fetchCountryPicks().then(setCountries).catch(() => setCountries([]));
  }, []);

  // Country/market define the legal SKU set, so changing either drops the selection.
  const scope = `${countryId}:${market}`;
  React.useEffect(() => setSkuIds([]), [userId]);
  const lastScope = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (lastScope.current !== null && lastScope.current !== scope) setSkuIds([]);
    lastScope.current = scope;
  }, [scope]);

  React.useEffect(() => {
    if (!countryId) return;
    let alive = true;
    fetchIntegrationFeeProfiles(market, Number(countryId))
      .then((rows) => {
        if (alive) setProfiles({ scope, rows });
      })
      .catch(() => {
        if (alive) setProfiles({ scope, rows: [] });
      });
    return () => {
      alive = false;
    };
  }, [countryId, market, scope]);

  // The country's standard price list for this market (what the wizard locks a merchant to).
  const feeProfileId = React.useMemo(() => {
    if (profiles.scope !== scope) return "";
    const wantOp = market === "dropshipping" ? "dropshipping" : "full_operation";
    return String(profiles.rows.find((p) => p.public && p.operation === wantOp)?.id ?? "");
  }, [profiles, scope, market]);

  const submit = async (): Promise<void> => {
    if (!grant) return;
    if (!storeName.trim()) {
      notify.error("Enter a store name.");
      return;
    }
    if (picksMerchant && !userId) {
      notify.error("Pick which merchant this connection belongs to.");
      return;
    }
    if (!countryId) {
      notify.error("Pick a country.");
      return;
    }
    if (!feeProfileId) {
      notify.error("This country has no price list for that market yet.");
      return;
    }
    if (specific && skuIds.length === 0) {
      notify.error("Pick at least one product.");
      return;
    }
    setBusy(true);
    try {
      await connectLightfunnels({
        grant,
        storeName: storeName.trim(),
        countryId: Number(countryId),
        market,
        feeProfileId: Number(feeProfileId),
        skuIds: specific ? skuIds : [],
        userId: picksMerchant ? userId : undefined,
      });
      clearLightfunnelsGrant();
      notify.success("Lightfunnels connected. New orders will arrive automatically.");
      router.replace("/integrations");
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  };

  if (grant === undefined) return null;

  if (grant === null) {
    return (
      <section className="mx-auto flex max-w-lg flex-col items-center gap-3 py-16 text-center">
        <PlatformLogo type="lightfunnels" className="h-12 w-12" />
        <h1 className="text-lg font-semibold">This install link has expired</h1>
        <p className="text-sm text-[var(--text-muted)]">
          Open YallahSell inside Lightfunnels and press Install again.
        </p>
      </section>
    );
  }

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6 py-8">
      <header className="flex items-center gap-3">
        <PlatformLogo type="lightfunnels" className="h-12 w-12" />
        <div>
          <h1 className="text-lg font-semibold">Finish connecting Lightfunnels</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Choose where you sell and which products. New orders then arrive on their own.
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        {picksMerchant && (
          <div className="sm:col-span-2">
            <SearchSelectField
              label="Merchant"
              name="userId"
              required
              invalid={false}
              value={userId}
              onChange={(v) => {
                setUserId(v);
                setMerchantLabel(merchants.find((m) => m.id === v)?.label ?? "");
              }}
              onSearch={searchMerchants}
              selectedLabel={merchantLabel}
              options={merchants.map((m) => ({ value: m.id, label: m.label }))}
            />
          </div>
        )}
        <TextField
          label="Store name"
          name="storeName"
          required
          invalid={false}
          value={storeName}
          onChange={setStoreName}
          placeholder="My Lightfunnels store"
        />
        <SearchSelectField
          label="Country"
          name="countryId"
          required
          invalid={false}
          value={countryId}
          onChange={setCountryId}
          options={countries.map((c) => ({
            value: String(c.id),
            label: locale === "ar" ? c.nameAr : c.nameEn,
          }))}
        />
        <div className="sm:col-span-2">
          <ProductScopePicker
            countryId={countryId ? Number(countryId) : null}
            userId={picksMerchant && userId ? userId : undefined}
            market={market}
            onMarketChange={setMarket}
            specific={specific}
            onSpecificChange={setSpecific}
            value={skuIds}
            onChange={setSkuIds}
          />
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="button" onClick={() => void submit()} disabled={busy}>
          {busy ? "Connecting…" : "Connect Lightfunnels"}
        </Button>
      </div>
    </section>
  );
}
