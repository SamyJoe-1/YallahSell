"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import { friendlyMessage } from "@/lib/useResource";
import { fetchPurchaseSupplier, type PurchaseSupplier } from "@/lib/api/purchases";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { EyeIcon } from "@/components/table/cells";
import { Icon } from "@/components/shell/icons";
import { Button } from "@/components/ui/Button";
import { SupplierForm } from "@/components/purchases/SupplierForm";
import { SupplierProductsDialog } from "@/components/purchases/SupplierProductsDialog";
import { EmptyNote, LoadingRows, useCan } from "@/components/purchases/ui";

export default function EditPurchaseSupplierPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useI18n();
  const can = useCan();
  const router = useAppRouter();
  const [supplier, setSupplier] = React.useState<PurchaseSupplier | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [products, setProducts] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    fetchPurchaseSupplier(Number(id))
      .then((s) => alive && setSupplier(s))
      .catch((e: unknown) => alive && setError(friendlyMessage(e).message));
    return () => {
      alive = false;
    };
  }, [id]);

  return (
    <div className="mx-auto max-w-3xl">
      {supplier && (
        <div className="mb-4 flex justify-end gap-2">
            {can("purchases.wallet.view") && (
              <Button size="sm" variant="outline" onClick={() => router.push(`/order-purchases/suppliers/${id}/wallet`)}>
                <Icon name="wallet" size={14} />
                {t("nav.wallet")}
              </Button>
            )}
            <Button size="sm" variant="success" onClick={() => setProducts(true)}>
              <EyeIcon />
              {t("act.view")}
            </Button>
        </div>
      )}
      {error ? <EmptyNote>{error}</EmptyNote> : supplier ? <SupplierForm supplier={supplier} onSaved={setSupplier} /> : <LoadingRows rows={5} />}
      {supplier && <SupplierProductsDialog supplier={supplier} open={products} onClose={() => setProducts(false)} />}
    </div>
  );
}
