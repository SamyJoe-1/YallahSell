"use client";

import { useParams } from "next/navigation";
import { CategoryForm } from "../../CategoryForm";
import { ErrorState } from "@/components/feedback/ErrorState";

/** Edit a category. Same component as /categories/create, with an id. */
export default function EditCategoryPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";

  // A non-numeric id is a bad URL, not a missing category: answering it with a
  // fetch would turn a typo into a round trip and a generic error.
  if (!/^\d+$/.test(id)) return <ErrorState code={404} />;
  return <CategoryForm categoryId={id} />;
}
