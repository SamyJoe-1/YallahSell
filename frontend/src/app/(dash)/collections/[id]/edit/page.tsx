"use client";

import { useParams } from "next/navigation";
import { CollectionForm } from "../../CollectionForm";
import { ErrorState } from "@/components/feedback/ErrorState";

/** Edit a collection. Same component as /collections/create, with an id. */
export default function EditCollectionPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";

  if (!/^\d+$/.test(id)) return <ErrorState code={404} />;
  return <CollectionForm collectionId={id} />;
}
