"use client";

import { ServiceView } from "@/components/dashboard/service/ServiceView";

/** `/dashboard/drop-shipping` — see ServiceView for why each service owns a
 *  real route folder rather than sharing a dynamic segment. */
export default function DropShippingPage() {
  return <ServiceView slug="dropshipping" />;
}
