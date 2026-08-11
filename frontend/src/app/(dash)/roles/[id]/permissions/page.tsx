"use client";

import { useParams } from "next/navigation";
import { RolePermissionsPage } from "../../RolePermissionsPage";
import { ErrorState } from "@/components/feedback/ErrorState";

export default function RolePermissionsRoute() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";

  // A non-numeric id is a bad URL, not a missing role — answering it with a
  // fetch would turn a typo into a server round trip and a generic error.
  if (!/^\d+$/.test(id)) return <ErrorState code={404} />;
  return <RolePermissionsPage roleId={id} />;
}
