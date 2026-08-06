"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { ProfilePage } from "@/components/profile/ProfilePage";
import { ErrorState } from "@/components/feedback/ErrorState";

/**
 * A user's profile — PREVIEW, the index tab.
 *
 * Preview first because opening a profile is a question about the person
 * ("who is this, how do I reach them"), and editing is the deliberate second
 * click. Same ordering rule the product hub follows for its own reasons.
 */
export default function UserProfileRoute() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";

  // A non-numeric id is a bad URL, not a missing user: answering it with a
  // fetch would turn a typo into a server round trip and a generic error.
  if (!/^\d+$/.test(id)) return <ErrorState code={404} />;
  return <ProfilePage target={id} tab="preview" />;
}
