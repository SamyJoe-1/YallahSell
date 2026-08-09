"use client";

import { useParams } from "next/navigation";
import { BannerForm } from "../../BannerForm";
import { ErrorState } from "@/components/feedback/ErrorState";

/** Edit a banner. Same component as /banners/create, with an id. */
export default function EditBannerPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";

  if (!/^\d+$/.test(id)) return <ErrorState code={404} />;
  return <BannerForm bannerId={id} />;
}
