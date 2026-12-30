"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { fetchPurchaseSupplier, type PurchaseSupplier } from "@/lib/api/purchases";
import { WalletView } from "@/components/purchases/WalletView";

export default function PurchaseSupplierWalletPage() {
  const { id } = useParams<{ id: string }>();
  const [supplier, setSupplier] = React.useState<PurchaseSupplier | null>(null);
  React.useEffect(() => {
    fetchPurchaseSupplier(Number(id)).then(setSupplier).catch(() => undefined);
  }, [id]);
  return <WalletView key={id} supplierId={Number(id)} defaultCurrency={supplier?.currencyCode} />;
}
