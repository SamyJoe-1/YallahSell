"use client";

import { useSearchParams } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import type { PurchaseStatus } from "@/lib/api/purchases";
import { OrdersTable } from "@/components/purchases/OrdersTable";

const VIEWS: PurchaseStatus[] = ["pending", "payment_approval", "processing", "finished"];

export default function PurchaseOrdersPage() {
  const { t } = useI18n();
  const view = useSearchParams().get("view");
  const status = VIEWS.find((v) => v === view);
  // Keyed: another status is another list, on its first page.
  return <OrdersTable key={status ?? "all"} status={status} title={status ? `${t("pur.orders")}: ${t(`pur.status.${status}`)}` : t("pur.orders")} />;
}
