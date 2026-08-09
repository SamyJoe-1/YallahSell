"use client";

import { useParams } from "next/navigation";
import { UserForm } from "../../UserForm";
import { ErrorState } from "@/components/feedback/ErrorState";

/**
 * Edit a user. Same component as /users/create, with an id.
 *
 * Sits alongside the read-only profile routes (`/users/[id]`,
 * `/users/[id]/information`) rather than replacing them: opening someone is a
 * question about the person, editing them is the deliberate second click —
 * the same ordering the product hub uses.
 */
export default function EditUserPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";

  // A non-numeric id is a bad URL, not a missing user: answering it with a
  // fetch would turn a typo into a server round trip and a generic error.
  if (!/^\d+$/.test(id)) return <ErrorState code={404} />;
  return <UserForm userId={id} />;
}
