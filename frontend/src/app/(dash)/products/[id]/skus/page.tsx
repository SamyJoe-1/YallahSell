"use client";
import { hasMerchantActions } from "@/lib/dashboard-kind";

import * as React from "react";
import { useParams } from "next/navigation";
import { SkusPage } from "@/components/product/SkusPage";
import { ErrorState } from "@/components/feedback/ErrorState";
import { useDashboardUser } from "@/components/shell/DashboardShell";

/** PART 2 — markets, countries, variants, SKUs and their prices. No stock. */
export default function ProductSkusRoute() {
  const params = useParams<{ id: string }>();
  const user = useDashboardUser();
  const id = Number(params?.id);

  if (!Number.isInteger(id) || id <= 0) {
    return <ErrorState code={404} />;
  }
  // Admin-only surface: the nav hides the tab (`products.skus`), and a merchant
  // reaching this URL directly gets the same 404 as any page he holds no grant
  // for — never the editor.
  if (hasMerchantActions(user?.roleKey) || !user?.permissions.includes("products.skus")) {
    return <ErrorState code={404} />;
  }
  return <SkusPage productId={id} />;
}
