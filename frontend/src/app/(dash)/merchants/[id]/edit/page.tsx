"use client";

import { useParams } from "next/navigation";
import { MerchantForm } from "../../MerchantForm";
import { ErrorState } from "@/components/feedback/ErrorState";

/** Edit a merchant's information. Same component as /merchants/create. */
export default function EditMerchantPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  if (!/^\d+$/.test(id)) return <ErrorState code={404} />;
  return <MerchantForm agentId={id} />;
}
