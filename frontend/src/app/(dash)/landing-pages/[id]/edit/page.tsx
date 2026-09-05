"use client";

import { useParams } from "next/navigation";
import { LandingWizard } from "@/components/landing/LandingWizard";
import { ErrorState } from "@/components/feedback/ErrorState";

export default function EditLandingPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  // CHAR(7), string everywhere — never Number(), which eats a leading zero.
  if (!id || !/^\d{7}$/.test(id)) return <ErrorState code={404} />;
  return <LandingWizard pageId={id} />;
}
