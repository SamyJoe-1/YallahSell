"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SearchSelectField } from "@/components/form/Field";
import { Spinner } from "@/components/ui/Modal";
import { StoreOnboarding } from "@/components/store-hub/StoreOnboarding";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { fetchOrderMarketers, type OrderMarketerOption } from "@/lib/api/orders";
import { fetchStoreSettings, type StoreSettings } from "@/lib/api/landing";
import { useI18n } from "@/lib/i18n";

/**
 * Stores → Create store (staff). Pick the merchant, then the same three-step
 * onboarding a merchant runs himself. One store per merchant per country.
 */
export default function CreateStorePage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const [merchants, setMerchants] = React.useState<OrderMarketerOption[]>([]);
  const [merchantId, setMerchantId] = React.useState("");
  const [s, setS] = React.useState<StoreSettings | null>(null);
  const [loading, setLoading] = React.useState(false);

  // Scoped server-side: staff see every merchant, an agency only its own.
  const searchMerchants = React.useCallback((q: string) => {
    fetchOrderMarketers(q, 50).then(setMerchants).catch(() => setMerchants([]));
  }, []);
  React.useEffect(() => {
    searchMerchants("");
  }, [searchMerchants]);

  const pick = (id: string) => {
    setMerchantId(id);
    setS(null);
    if (!id) return;
    setLoading(true);
    // `?store=new`: the settings of a store not created yet.
    window.history.replaceState(null, "", "?store=new");
    fetchStoreSettings(id)
      .then(setS)
      .finally(() => setLoading(false));
  };

  return (
    <div className="flex w-full flex-col gap-4">
      <Link href="/stores" className="inline-flex items-center gap-1 self-start text-sm text-[var(--text-body)] hover:underline">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {t("nav.allStores")}
      </Link>
      <div className="max-w-sm">
        <SearchSelectField
          label={t("col.merchant")}
          name="merchantId"
          required
          value={merchantId}
          onChange={pick}
          onSearch={searchMerchants}
          options={merchants.map((m) => ({ value: m.id, label: m.label }))}
          placeholder={t("store.pickMerchant")}
        />
      </div>
      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : null}
      {s ? (
        <StoreOnboarding
          key={merchantId}
          settings={s}
          merchantId={merchantId}
          onDone={(next, nextTab) =>
            router.push(`/stores/${merchantId}?store=${next.id}${nextTab ? `&tab=${nextTab}` : ""}`)
          }
        />
      ) : null}
    </div>
  );
}
