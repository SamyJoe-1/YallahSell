"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SearchSelectField } from "@/components/form/Field";
import { Spinner } from "@/components/ui/Modal";
import { StoreOnboarding } from "@/components/store-hub/StoreOnboarding";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { fetchUsers, type AdminUserRow } from "@/lib/api/admin";
import { fetchStoreSettings, type StoreSettings } from "@/lib/api/landing";
import { useI18n } from "@/lib/i18n";

/**
 * Stores → Create store (staff). Pick the merchant, then the same three-step
 * onboarding a merchant runs himself. A merchant who already has a store is
 * sent straight to it — one store per merchant.
 */
export default function CreateStorePage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const [merchants, setMerchants] = React.useState<AdminUserRow[]>([]);
  const [merchantId, setMerchantId] = React.useState("");
  const [s, setS] = React.useState<StoreSettings | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    q.append("roleKeys", "merchant");
    fetchUsers(q).then((p) => setMerchants(p.rows)).catch(() => setMerchants([]));
  }, []);

  const pick = (id: string) => {
    setMerchantId(id);
    setS(null);
    if (!id) return;
    setLoading(true);
    fetchStoreSettings(id)
      .then((x) => {
        if (x.exists) router.push(`/stores/${id}`);
        else setS(x);
      })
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
          options={merchants.map((m) => ({ value: m.id, label: m.username ?? m.email }))}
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
          onDone={(_, nextTab) => router.push(`/stores/${merchantId}${nextTab ? `?tab=${nextTab}` : ""}`)}
        />
      ) : null}
    </div>
  );
}
