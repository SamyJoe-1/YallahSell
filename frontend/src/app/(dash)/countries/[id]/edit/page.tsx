"use client";

import { useParams } from "next/navigation";
import { CountryForm } from "../../CountryForm";
import { ErrorState } from "@/components/feedback/ErrorState";

/** Edit a country's identity. Same component as /countries/create, with an id. */
export default function EditCountryPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";

  if (!/^\d+$/.test(id)) return <ErrorState code={404} />;
  return <CountryForm countryId={id} />;
}
