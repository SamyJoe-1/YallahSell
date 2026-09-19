"use client";

import * as React from "react";
import Link from "next/link";
import { Spinner } from "@/components/ui/Modal";
import { notify } from "@/lib/notify";
import { uploadAvatar, uploadBanner } from "@/lib/api/media";
import { Avatar } from "./Avatar";
import { ProfileCover } from "./ProfileCover";

/**
 * THE PICTURE FIELD — the profile card itself, made editable in place.
 *
 * WHAT THIS REPLACES, AND WHY. The old avatar control was a small circle with
 * an "Upload" button beside it, and the cover had no control at all. Two
 * problems with that shape, and only one of them is cosmetic:
 *
 *   1. It does not show you what you are editing. A 72px circle next to a
 *      button tells you nothing about how the picture sits under the name, how
 *      much of it the card crops, or whether it works against the cover. This
 *      component IS the card — same cover height, same avatar size, same
 *      overlap — so what you adjust is what other people will see.
 *   2. A labelled button is a form control; a picture with a camera on it is
 *      an invitation. That difference is the entire reason covers go unset.
 *
 * THE CONTROLS ARE ALWAYS VISIBLE, never hover-only. Hover-revealed affordances
 * do not exist on a touch screen, and this dashboard is used on tablets. Hover
 * strengthens them here; it is not what makes them discoverable.
 *
 * IT WRITES URLS INTO FORM STATE AND NOTHING ELSE. Uploading stores a file and
 * hands back a URL — the profile save owns both columns. So an upload the user
 * then abandons leaves an orphaned file rather than a changed account, which is
 * the right way round, and "Save changes" remains the only thing that commits.
 * That is also why removing a picture only clears the field: nothing is
 * destroyed until the save, and until then the change is still undoable by
 * leaving the page.
 */
export function ProfileMediaField({
  avatar,
  banner,
  onAvatarChange,
  onBannerChange,
  username,
  firstName,
  lastName,
  disabled,
  viewHref,
}: {
  avatar: string;
  banner: string;
  onAvatarChange: (v: string) => void;
  onBannerChange: (v: string) => void;
  username: string;
  firstName?: string | null;
  lastName?: string | null;
  disabled?: boolean;
  viewHref?: string;
}) {
  return (
    <div className="sm:col-span-2">
      {/* pb-[52px] = half the 104px avatar, making room for the overhang */}
      <div className="relative pb-[52px]">
        <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
          <BannerSlot
            value={banner}
            onChange={onBannerChange}
            username={username}
            disabled={disabled}
            viewHref={viewHref}
          />
        </div>
        {/* Avatar center sits exactly on the card's bottom edge */}
        <div className="absolute bottom-0 start-5 z-10">
          <AvatarSlot
            value={avatar}
            onChange={onAvatarChange}
            username={username}
            firstName={firstName}
            lastName={lastName}
            disabled={disabled}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * The cover strip: the image (or the generated artwork), with its own controls
 * pinned to the far corner.
 *
 * The whole strip is NOT one big button. It is tempting, and it is wrong: a
 * click target that covers the entire band opens a file dialog every time
 * someone tries to select the text next to it or drags the page on a tablet.
 * The affordance is a discrete control that says what it does.
 */
function BannerSlot({
  value,
  onChange,
  username,
  disabled,
  viewHref,
}: {
  value: string;
  onChange: (v: string) => void;
  username: string;
  disabled?: boolean;
  viewHref?: string;
}) {
  const { inputRef, busy, pick, onFile } = useUploadSlot(uploadBanner, onChange);

  return (
    <div className="relative h-40 w-full sm:h-52">
      <ProfileCover src={value || null} seed={username} />

      {/* View button (left side) — mirror of controls (right side) */}
      {viewHref && (
        <div className="absolute start-0 top-0 flex items-center gap-2 p-3">
          <Link
            href={viewHref}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-black/45 px-3.5 text-sm font-semibold text-white ring-1 ring-white/25 backdrop-blur-sm transition hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <span className="hidden text-xs font-semibold sm:inline">View</span>
          </Link>
        </div>
      )}

      {/* A readability scrim UNDER the controls only, not over the whole
          cover: the buttons are white-on-glass and a user's own photograph is
          allowed to be bright there. Darkening the entire band to protect two
          buttons would mean nobody ever sees their cover as published. */}
      <div className="absolute end-0 top-0 flex items-center gap-2 p-3">
        <IconButton
          label={value ? "Replace cover image" : "Upload a cover image"}
          onClick={pick}
          disabled={disabled || busy}
          busy={busy}
        >
          <CameraIcon />
          <span className="hidden text-xs font-semibold sm:inline">
            {value ? "Change cover" : "Add cover"}
          </span>
        </IconButton>
        {value && (
          <IconButton
            label="Remove the cover image"
            onClick={() => onChange("")}
            disabled={disabled || busy}
          >
            <TrashIcon />
          </IconButton>
        )}
      </div>

      {/* Says what the empty state IS, so it does not read as a picture that
          failed to load. It sits bottom-start, clear of the avatar's overlap
          on the start edge… which is exactly where the avatar goes — so it is
          hidden below `sm`, where the card is narrow enough for them to
          collide. */}
      <FileInput ref={inputRef} onFile={onFile} />
    </div>
  );
}

/**
 * The avatar: the circle, with the camera badge on it.
 *
 * The badge sits at the bottom-END corner rather than centred over the face.
 * A control laid over the middle of a picture obscures the thing being judged,
 * and every product that has solved this — every one — puts it on the rim.
 */
function AvatarSlot({
  value,
  onChange,
  username,
  firstName,
  lastName,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  username: string;
  firstName?: string | null;
  lastName?: string | null;
  disabled?: boolean;
}) {
  const { inputRef, busy, pick, onFile } = useUploadSlot(uploadAvatar, onChange);

  return (
    <div className="relative shrink-0">
      <Avatar
        src={value}
        firstName={firstName}
        lastName={lastName}
        username={username}
        size={104}
        className="ring-4 ring-[var(--surface)]"
      />

      {busy && (
        <span
          className="absolute inset-0 grid place-items-center rounded-full bg-black/45 text-white"
          aria-hidden
        >
          <Spinner />
        </span>
      )}

      <button
        type="button"
        onClick={pick}
        disabled={disabled || busy}
        aria-label={value ? "Replace the profile picture" : "Upload a profile picture"}
        title={value ? "Replace the profile picture" : "Upload a profile picture"}
        className="absolute bottom-0 end-0 grid h-9 w-9 place-items-center rounded-full bg-black/60 text-white shadow-[var(--shadow-sm)] ring-2 ring-[var(--surface)] transition hover:bg-black/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <CameraIcon />
      </button>

      {value && !busy && (
        <button
          type="button"
          onClick={() => onChange("")}
          disabled={disabled}
          aria-label="Remove the profile picture"
          title="Remove the profile picture"
          className="absolute bottom-0 start-0 grid h-7 w-7 place-items-center rounded-full bg-[var(--surface)] text-[var(--text-muted)] shadow-[var(--shadow-sm)] ring-1 ring-[var(--border)] transition hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
        >
          <TrashIcon />
        </button>
      )}

      <FileInput ref={inputRef} onFile={onFile} />
    </div>
  );
}

/**
 * The upload half of a slot: the hidden input's ref, the in-flight flag, and
 * the send.
 *
 * ONE HOOK FOR BOTH because the failure handling is the part worth having in
 * exactly one place. THE EXISTING VALUE SURVIVES A FAILED UPLOAD — losing a
 * picture that was already set to a network blip is worse than the blip, and
 * that is the kind of rule that quietly stops being true in the copy nobody
 * looked at.
 */
function useUploadSlot(
  send: (file: File) => Promise<string>,
  onChange: (v: string) => void,
) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = React.useState(false);

  const onFile = async (file: File): Promise<void> => {
    setBusy(true);
    try {
      onChange(await send(file));
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "The upload failed.");
    } finally {
      setBusy(false);
    }
  };

  return {
    inputRef,
    busy,
    pick: () => inputRef.current?.click(),
    onFile,
  };
}

/** The hidden `<input type=file>`. Its own component so neither slot can ship
 *  without the value reset below. */
const FileInput = React.forwardRef<
  HTMLInputElement,
  { onFile: (f: File) => void | Promise<void> }
>(function FileInput({ onFile }, ref) {
  return (
    <input
      ref={ref}
      type="file"
      accept="image/jpeg,image/png,image/webp"
      className="hidden"
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) void onFile(f);
        // Reset, so choosing the SAME file twice still fires onChange — which
        // is precisely what someone does after cropping it and trying again.
        e.target.value = "";
      }}
    />
  );
});

/** A glass control for use over an arbitrary image. Readable on a white photo
 *  and on a black one, which a plain surface-coloured button is not. */
function IconButton({
  label,
  onClick,
  disabled,
  busy,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-2 text-white backdrop-blur-sm transition hover:bg-black/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"
    >
      {busy ? <Spinner /> : children}
    </button>
  );
}

function CameraIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
      <circle cx="12" cy="13.5" r="3.5" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 7h16M10 7V5h4v2M6 7l1 13h10l1-13M10 11v6M14 11v6" />
    </svg>
  );
}
