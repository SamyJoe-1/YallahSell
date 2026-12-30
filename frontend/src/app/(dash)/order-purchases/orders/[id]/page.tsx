"use client";

import { useParams } from "next/navigation";
import { OrderEditor } from "@/components/purchases/OrderEditor";

export default function PurchaseOrderPage() {
  const { id } = useParams<{ id: string }>();
  // Keyed, so another order is a fresh page with nothing left over.
  return <OrderEditor key={id} id={id} />;
}
