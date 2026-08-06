"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { ProfilePage } from "@/components/profile/ProfilePage";
import { ErrorState } from "@/components/feedback/ErrorState";

/** A user's profile — INFORMATION. Read-only unless the viewer holds `users.manage`. */
export default function UserProfileInformationRoute() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";

  if (!/^\d+$/.test(id)) return <ErrorState code={404} />;
  return <ProfilePage target={id} tab="information" />;
}
