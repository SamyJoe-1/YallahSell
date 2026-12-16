"use client";

import * as React from "react";
import { Avatar } from "./Avatar";
import { ProfileCover } from "./ProfileCover";
import { ConfirmEmail } from "./ConfirmEmail";
import { SocialIcon, hasSocialIcon } from "./social-icons";
import { StatusPill } from "@/components/table/cells";
import type { UserProfile } from "@/lib/api/profile";

/**
 * PREVIEW — the public-facing card, exactly as another person meets it.
 *
 * NOT a read-only rendering of the Information form. It shows what is
 * published: the picture, the name, the handle, the roles, and the social links
 * that exist. Contact details appear only when the viewer is entitled to them —
 * and they are absent from the payload otherwise, so this component cannot leak
 * what it was never sent.
 *
 * A PLATFORM WITH NO LINK HAS NO ICON. The server sends only the rows a user
 * filled in, so "hide the empty ones" is not a decision made here — there is
 * nothing to hide. That is why the icon row is a map over `socials` with no
 * conditional inside it.
 */
export function ProfilePreview({
  profile,
  /**
   * Overlaid on the top-END corner of the cover. This is where the profile's
   * only action lives on BOTH routes — see `ProfilePage` for why the tab strip
   * that used to carry it is gone. Undefined means the viewer holds no grant
   * that would let them edit, so nothing is drawn at all.
   */
  actions,
  accountManager,
  onEmailVerified,
}: {
  profile: UserProfile;
  /** Admin-only. undefined = not entitled / still loading (row hidden); null = none assigned. */
  accountManager?: { id: string; label: string } | null;
  actions?: React.ReactNode;
  onEmailVerified: () => void;
}) {
  const fullName = [profile.firstName, profile.lastName].filter(Boolean).join(" ");
  const socials = profile.socials.filter((s) => hasSocialIcon(s.platform));

  return (
    <div className="relative overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-xs)]">
      {/* `relative` lives on the CARD, not the band below: giving the band
          itself `position` would promote it into a later CSS paint phase
          than its static in-flow sibling (the avatar/name block), which
          paints the band OVER content that is supposed to overlap it. */}
      {actions && <div className="absolute end-3 top-3 z-10">{actions}</div>}

      {/*
        THE COVER — the user's image, or artwork generated from their handle.

        It used to be a flat brand band, on the reasoning that a cover image is
        a second upload and a second thing to go missing. That reasoning is
        answered rather than ignored: the upload exists now, and the fallback
        is not a gap but a composed piece of art (see `ProfileCover`), so the
        common case — nobody sets one — is the case that looks deliberate.

        TALLER, and not merely for effect. At 96px the band was thinner than
        the avatar that overlaps it, so any uploaded photograph was cropped to
        a strip and the card read as an avatar with a stripe behind it. At
        160/208 the cover is the first thing the eye lands on, which is what a
        cover is for.
      */}
      <div className="h-40 w-full sm:h-52">
        <ProfileCover src={profile.banner} seed={profile.username} />
      </div>

      <div className="px-5 pb-6">
        <div className="-mt-12 flex flex-wrap items-end gap-4 sm:-mt-14">
          <Avatar
            src={profile.avatar}
            firstName={profile.firstName}
            lastName={profile.lastName}
            username={profile.username}
            size={104}
            className="ring-4 ring-[var(--surface)]"
          />
          <div className="min-w-0 flex-1 pb-1">
            {/* The handle is the heading when there is no name to show — a
                viewer without `users.viewPii` must still get a title, not a
                blank line where one was expected. */}
            <h1 className="truncate font-display text-2xl font-bold text-[var(--text-strong)]">
              {fullName || profile.username}
            </h1>
            <p className="mt-0.5 truncate text-sm text-[var(--text-muted)]">
              @{profile.username}
              {profile.storeName && (
                <span className="text-[var(--text-body)]"> · {profile.storeName}</span>
              )}
            </p>
          </div>
          <div className="pb-1">
            <StatusPill status={profile.status} />
          </div>
        </div>

        {profile.roleNames.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-1.5">
            {profile.roleNames.map((name, i) => (
              <li
                key={name}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  // The primary role arrives first (the server sorts it there)
                  // and is the one the token carries, so it is the one that
                  // reads as the answer to "who is this".
                  i === 0
                    ? "bg-[var(--color-primary)] text-white"
                    : "bg-[var(--surface-2)] text-[var(--text-body)]"
                }`}
              >
                {name}
              </li>
            ))}
          </ul>
        )}

        {socials.length > 0 && (
          <nav aria-label="Social links" className="mt-5 flex flex-wrap gap-2">
            {socials.map((s) => (
              <a
                key={s.platform}
                href={s.url}
                target="_blank"
                /*
                  `noopener` is the security half — without it the opened page
                  gets a handle on this one via `window.opener` and can navigate
                  it somewhere that looks like a login screen. `noreferrer`
                  keeps the dashboard URL, which contains a user id, out of the
                  destination's referer log.
                */
                rel="noopener noreferrer nofollow"
                title={`${s.label} — ${s.url}`}
                aria-label={s.label}
                className="grid h-10 w-10 place-items-center rounded-full border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-body)] transition hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
              >
                <SocialIcon platform={s.platform} />
              </a>
            ))}
          </nav>
        )}

        <dl className="mt-6 grid gap-x-6 gap-y-4 border-t border-[var(--border)] pt-5 sm:grid-cols-2">
          {/* Contact rows render only when the server actually sent them. The
              check is on the VALUE, not on a permission flag, precisely so this
              component never has to know the permission rules. */}
          {profile.email && (
            <Row
              label="Email"
              verified={profile.emailVerified}
              action={
                profile.isSelf && !profile.emailVerified ? (
                  <ConfirmEmail email={profile.email} onVerified={onEmailVerified} />
                ) : null
              }
            >
              <a
                href={`mailto:${profile.email}`}
                className="break-all hover:text-[var(--color-primary)]"
              >
                {profile.email}
              </a>
            </Row>
          )}
          {profile.phone && (
            <Row label="Phone" verified={profile.phoneVerified}>
              <a href={`tel:${profile.phone}`} className="hover:text-[var(--color-primary)]">
                {profile.phone}
              </a>
            </Row>
          )}
          {profile.countryCode && <Row label="Country">{profile.countryCode}</Row>}
          {accountManager !== undefined && (
            <Row label="Account manager">
              {accountManager ? (
                <a
                  href={`/users/${accountManager.id}`}
                  className="hover:text-[var(--color-primary)]"
                >
                  {accountManager.label}
                </a>
              ) : (
                <span className="text-[var(--text-muted)]">Not assigned</span>
              )}
            </Row>
          )}
          <Row label="Member since">
            {new Date(profile.createdAt).toLocaleDateString(undefined, {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </Row>
        </dl>
      </div>
    </div>
  );
}

function Row({
  label,
  verified,
  action,
  children,
}: {
  label: string;
  /** Undefined = the concept does not apply; the badge is omitted entirely. */
  verified?: boolean;
  /** Sits right after the badge. */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        {label}
        {verified === true && (
          <span className="rounded-full bg-success/15 px-1.5 py-px text-[9px] font-bold uppercase text-success">
            Verified
          </span>
        )}
        {verified === false && (
          <span className="rounded-full bg-warning/15 px-1.5 py-px text-[9px] font-bold uppercase text-warning">
            Unverified
          </span>
        )}
        {action}
      </dt>
      <dd className="mt-1 truncate text-sm text-[var(--text-strong)]">{children}</dd>
    </div>
  );
}
