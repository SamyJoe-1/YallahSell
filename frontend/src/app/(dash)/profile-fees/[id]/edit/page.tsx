"use client";

import { useParams } from "next/navigation";
import { ProfileFeeForm } from "@/components/finance/ProfileFeeForm";
import { ErrorState } from "@/components/feedback/ErrorState";

/** Edit a fee profile. Same component as /profile-fees/create, with an id. */
export default function EditProfileFeePage() {
  const params = useParams<{ id: string }>();
  const id = Number(params?.id);

  // A non-numeric id is a bad URL, not a missing profile: answering it with a
  // fetch would turn a typo into a server round trip and a generic error.
  if (!Number.isInteger(id) || id <= 0) {
    return <ErrorState code={404} />;
  }
  return <ProfileFeeForm profileId={id} />;
}
