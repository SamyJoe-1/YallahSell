"use client";

import * as React from "react";
import Link from "next/link";
import { ErrorState, type ErrorCode } from "@/components/feedback/ErrorState";
import { ProfilePreview } from "./ProfilePreview";
import { ProfileInformation } from "./ProfileInformation";
import { fetchMyProfile, fetchUserProfile, type UserProfile } from "@/lib/api/profile";
import { fetchUser } from "@/lib/api/admin";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { EditIcon } from "@/components/table/cells";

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
 *
 * NEITHER ROUTE HAS A TAB STRIP. Both used to reach their editor through a
 * segmented Preview/Information nav sitting above the card. It went, and not
 * only because it was one more row of chrome:
 *
 *   • A two-tab strip where one tab is "the thing you are already looking at"
 *     is a control that is 50% inert. Its real job was a single verb — EDIT —
 *     dressed as navigation.
 *   • It sat OUTSIDE the card, so the one action a profile offers was detached
 *     from the object it acts on, and the cover — now the largest, most
 *     deliberate element on the page — had nothing on it.
 *
 * What replaces it is one overlaid button on the cover, on BOTH routes, so the
 * two are learned once. The difference between them stays where it belongs, in
 * permissions rather than in layout: your own profile always offers it, and
 * someone else's offers it only to a viewer holding `users.manage`.
 */
export function ProfilePage({
  /** Numeric id, or "me" for the signed-in user. */
  target,
  /** Which tab this route renders. Admin routes only ever pass "preview". */
  tab,
}: {
  target: string | "me";
  tab: "preview" | "information";
}) {
  const self = target === "me";
  const base = self ? "/account" : `/users/${target}`;
  const dashboardUser = useDashboardUser();
  const canManage = (dashboardUser?.permissions ?? []).includes("users.manage");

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

  // Admin-only: who manages this account. Gated on the same grant that lets the
  // viewer assign one, and never requested for the viewer's own profile.
  const canSeeManager =
    !self &&
    (canManage || (dashboardUser?.permissions ?? []).includes("users.assignManager"));
  const [manager, setManager] = React.useState<{ id: string; label: string } | null | undefined>(
    undefined,
  );
  React.useEffect(() => {
    if (!canSeeManager) return;
    let live = true;
    fetchUser(target)
      .then((u) => {
        if (!live) return;
        setManager(
          u.accountManagerId
            ? { id: u.accountManagerId, label: u.accountManagerLabel ?? `#${u.accountManagerId}` }
            : null,
        );
      })
      .catch(() => live && setManager(undefined));
    return () => {
      live = false;
    };
  }, [canSeeManager, target]);

  if (error) return <ErrorState code={error} />;

  return (
    <div className="space-y-4">
      {/* The skeleton keeps the layout in place while the profile arrives, so
          it does not jump once the fetch resolves. */}
      {!profile ? (
        <div
          aria-busy="true"
          className="h-64 animate-pulse rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-2)]"
        />
      ) : tab === "preview" ? (
        <ProfilePreview
          profile={profile}
          onEmailVerified={load}
          accountManager={canSeeManager ? manager : undefined}
          /*
            THE ONE ACTION A PROFILE OFFERS, overlaid on the cover.

            PERMISSION-GATED, NOT DISABLED. A viewer without `users.manage`
            gets no button at all rather than a greyed one — a control that
            exists only to refuse is noise, and it advertises the route to
            someone who cannot use it.

            `/account/information` for oneself, `/users/42/edit` for anyone
            else: two different editors, because they are two different
            permissions and two different forms. The BUTTON is identical on
            both, which is the whole point of moving it here.
          */
          actions={
            self || canManage ? (
              <Link
                href={self ? `${base}/information` : `${base}/edit`}
                /*
                  Dark glass, not a surface-coloured chip. This sits over an
                  image the user chose, which may be a white product shot or a
                  night photograph — a button tinted with the theme's surface
                  is legible on exactly one of those. Black at 45% with a blur
                  behind white text clears contrast on both, and it is the same
                  treatment the cover's own upload controls use in the editor,
                  so the two read as one system.
                */
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-black/45 px-3.5 text-sm font-semibold text-white ring-1 ring-white/25 backdrop-blur-sm transition hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <EditIcon />
                Edit profile
              </Link>
            ) : undefined
          }
        />
      ) : (
        <ProfileInformation profile={profile} onSaved={load} viewHref={base} />
      )}
    </div>
  );
}
