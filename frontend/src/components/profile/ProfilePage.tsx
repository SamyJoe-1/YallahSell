"use client";

import * as React from "react";
import { ErrorState, type ErrorCode } from "@/components/feedback/ErrorState";
import { ProfileNav } from "./ProfileNav";
import { ProfilePreview } from "./ProfilePreview";
import { ProfileInformation } from "./ProfileInformation";
import { fetchMyProfile, fetchUserProfile, type UserProfile } from "@/lib/api/profile";

/**
 * The whole profile hub, for both routes.
 *
 * `/users/42` and `/account` differ in exactly two things — which query loads
 * the data and what the tabs link to — so they are two thin route files over
 * this one component rather than two pages. The alternative is a second copy
 * that drifts, and the copy that misses the next fix is always the one nobody
 * remembers exists.
 *
 * LOADING IS OWNED HERE, not by each tab. Both tabs read the same profile, and
 * a per-tab fetch would make switching tabs a round trip that repaints a header
 * which did not change — and would let the two tabs disagree after a save.
 */
export function ProfilePage({
  /** Numeric id, or "me" for the signed-in user. */
  target,
  /** Which tab this route renders. */
  tab,
}: {
  target: string | "me";
  tab: "preview" | "information";
}) {
  const self = target === "me";
  const base = self ? "/account" : `/users/${target}`;

  const [profile, setProfile] = React.useState<UserProfile | null>(null);
  const [error, setError] = React.useState<ErrorCode | null>(null);

  const load = React.useCallback(() => {
    const request = self ? fetchMyProfile() : fetchUserProfile(target);
    request
      .then((p) => {
        setError(null);
        setProfile(p);
      })
      .catch((e: unknown) => {
        const message = e instanceof Error ? e.message : "";
        // A missing user and a forbidden one are different pages, and answering
        // 500 for both turns "you may not see this" into "we are broken".
        setError(
          /not exist|not found/i.test(message)
            ? 404
            : /access|forbidden|permission/i.test(message)
              ? 403
              : 500,
        );
      });
  }, [self, target]);

  React.useEffect(load, [load]);

  if (error) return <ErrorState code={error} />;

  return (
    <div className="space-y-4">
      <ProfileNav base={base} />

      {/* The skeleton keeps the tab strip in place while the profile arrives, so
          switching tabs does not make the page jump. */}
      {!profile ? (
        <div
          aria-busy="true"
          className="h-64 animate-pulse rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-2)]"
        />
      ) : tab === "preview" ? (
        <ProfilePreview profile={profile} />
      ) : (
        <ProfileInformation profile={profile} onSaved={load} />
      )}
    </div>
  );
}
