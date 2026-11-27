"use client";
import { hasMerchantActions } from "@/lib/dashboard-kind";

import * as React from "react";
import { useParams } from "next/navigation";
import { StatusPage } from "@/components/product/StatusPage";
import { ErrorState } from "@/components/feedback/ErrorState";
import { useDashboardUser } from "@/components/shell/DashboardShell";

/** STATUS — the approval workflow, on its own tab rather than under a form. */
export default function ProductStatusRoute() {
  const params = useParams<{ id: string }>();
  const user = useDashboardUser();
  const id = Number(params?.id);

  if (!Number.isInteger(id) || id <= 0) {
    return <ErrorState code={404} />;
  }
  // The approval workflow is not a merchant surface — the nav hides the tab,
  // and a merchant reaching this URL directly gets the same 404 as any other
  // page they hold no grant for. They see their product's standing on the
  // products list and product header instead.
  if (hasMerchantActions(user?.roleKey)) {
    return <ErrorState code={404} />;
  }
  return <StatusPage productId={id} />;
}
