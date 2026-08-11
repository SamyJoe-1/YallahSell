"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { TextField, FieldShell, fieldClass } from "@/components/form/Field";
import {
  email as emailRule,
  failuresToErrors,
  maxLength,
  pattern,
  required,
  reportValidation,
  validateValues,
  type FormSchema,
  type ServerFieldRule,
} from "@/lib/form";
import { notify } from "@/lib/notify";
import { GraphQLError } from "@/lib/graphql";
import { friendlyMessage } from "@/lib/useResource";
import { uploadAvatar } from "@/lib/api/media";
import { Avatar } from "./Avatar";
import { SocialIcon } from "./social-icons";
import {
  fetchSocialPlatforms,
  saveProfile,
  type SocialPlatformOption,
  type UserProfile,
} from "@/lib/api/profile";

interface ProfileValues extends Record<string, unknown> {
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  phone: string;
  countryCode: string;
  storeName: string;
}

/**
 * `canEditIdentity` is a schema INPUT, not a branch inside the save.
 *
 * The handle and the address are omitted from the payload entirely when the
 * viewer may not change them, so validating a locked field would block the
 * save on a value that is never sent — and the value in the box is the
 * server's own, which it has already accepted.
 */
function buildProfileSchema(canEditIdentity: boolean): FormSchema<ProfileValues> {
  return {
    firstName: { label: "First name", rules: [required(), maxLength(120)] },
    lastName: { label: "Last name", rules: [required(), maxLength(120)] },
    ...(canEditIdentity
      ? {
          username: {
            label: "Username",
            // Mirrors the server's column and its allow-list, so the common
            // mistakes are caught before a round trip rather than after one.
            rules: [
              required(),
              pattern(
                /^[a-z0-9][a-z0-9._-]{2,59}$/i,
                "3–60 characters, starting with a letter or number, using only letters, numbers, dots, underscores or hyphens",
              ),
            ],
          },
          email: {
            label: "Email",
            rules: [required(), emailRule(), maxLength(191)],
          },
        }
      : {}),
    phone: { label: "Phone", rules: [maxLength(32)] },
    countryCode: { label: "Country", rules: [] },
    storeName: { label: "Store name", rules: [maxLength(120)] },
  };
}

const PROFILE_SERVER_FIELDS: Array<ServerFieldRule<ProfileValues>> = [
  { match: /handle .* is taken/i, field: "username" },
  { match: /is already registered|email .* (taken|in use)/i, field: "email" },
];

/**
 * INFORMATION — the editable half of a profile.
 *
 * WHAT IS READ-ONLY, AND WHY IT IS THE SERVER THAT DECIDES
 * `username` and `email` are locked to their owner and open to an admin. That
 * split is carried on the payload as `canEditIdentity`, computed from the
 * viewer's `users.manage` grant, and this form only renders it. The reasoning
 * lives on the backend model: the handle is what other people have linked to
 * and what audit lines were written against, and the email address is the
 * account-recovery channel — a hijacked session must not be able to repoint
 * either one into a permanent takeover.
 *
 * The lock is NOT the security boundary. `updateMyProfile` drops both fields
 * server-side regardless of what is sent; `readOnly` here is the honest UI for
 * a rule enforced elsewhere, not the rule itself.
 *
 * ONE SAVE FOR THE WHOLE TAB. The socials are a set, and applying them link by
 * link means a profile that can end up half-written with no way to tell which
 * half failed — so the mutation takes everything and the server writes it in
 * one transaction.
 */
export function ProfileInformation({
  profile,
  onSaved,
  /**
   * Which piece renders — `/account` wants both together (unchanged layout:
   * avatar inside the Identity card, Social links below it); the admin edit
   * page splits them across two tabs, avatar moving in WITH social links
   * rather than with the name fields (the owner's call, not a default).
   * State and the save button are the SAME instance either way — see the
   * note above the AVATAR field for why a second mounted copy would be a
   * data-loss bug, not just a layout difference.
   */
  section = "all",
}: {
  profile: UserProfile;
  /** Refetch — the parent owns the loaded profile, so it must be told. */
  onSaved: () => void;
  section?: "all" | "identity" | "avatar-social";
}) {
  const ro = !profile.canEdit;

  const [firstName, setFirstName] = React.useState(profile.firstName ?? "");
  const [lastName, setLastName] = React.useState(profile.lastName ?? "");
  const [username, setUsername] = React.useState(profile.username);
  const [email, setEmail] = React.useState(profile.email ?? "");
  const [phone, setPhone] = React.useState(profile.phone ?? "");
  const [countryCode, setCountryCode] = React.useState(profile.countryCode ?? "");
  const [avatar, setAvatar] = React.useState(profile.avatar ?? "");
  const [storeName, setStoreName] = React.useState(profile.storeName ?? "");

  /** platform key → url. The form's working copy of the whole set. */
  const [links, setLinks] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(profile.socials.map((s) => [s.platform, s.url])),
  );

  const [platforms, setPlatforms] = React.useState<SocialPlatformOption[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  /*
    Re-seed when the parent hands over a fresh profile — after a save, or when
    the route changes user. Without it the form keeps showing what was typed
    before the refetch, which reads as "the save was ignored".

    ADJUSTED DURING RENDER rather than in an effect, for the same reason as
    `Avatar`: an effect paints one frame of the previous user's details under
    the new user's heading before correcting itself. React re-runs the
    component on a setState during render before committing to the DOM, so that
    frame never exists.

    Keyed on the profile OBJECT IDENTITY, not on `profile.id`: a save returns
    the same id with new values, and an id-keyed reset would skip it.
  */
  const [seeded, setSeeded] = React.useState(profile);
  if (seeded !== profile) {
    setSeeded(profile);
    setFirstName(profile.firstName ?? "");
    setLastName(profile.lastName ?? "");
    setUsername(profile.username);
    setEmail(profile.email ?? "");
    setPhone(profile.phone ?? "");
    setCountryCode(profile.countryCode ?? "");
    setAvatar(profile.avatar ?? "");
    setStoreName(profile.storeName ?? "");
    setLinks(Object.fromEntries(profile.socials.map((s) => [s.platform, s.url])));
    setErrors({});
  }

  // The platform list comes from the API that also validates the writes — see
  // lib/api/profile. A failure here leaves the identity fields fully usable and
  // only costs the social section, so it does not block the form.
  React.useEffect(() => {
    fetchSocialPlatforms()
      .then(setPlatforms)
      .catch(() => notify.warning("Could not load the list of social networks."));
  }, []);

  const save = async (): Promise<void> => {
    const found = validateValues(buildProfileSchema(profile.canEditIdentity), {
      firstName,
      lastName,
      username,
      email,
      phone,
      countryCode,
      storeName,
    });
    setErrors(failuresToErrors(found));
    if (!reportValidation(found)) return;

    setBusy(true);
    try {
      await saveProfile(
        {
          ...(profile.isSelf ? {} : { userId: profile.id }),
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone: phone.trim() || undefined,
          avatar: avatar.trim() || undefined,
          countryCode: countryCode.trim().toUpperCase() || undefined,
          storeName: storeName.trim(),
          // Sent ONLY when the viewer may change them. Omitted means "leave
          // alone" on the server, which is what a locked field should do.
          ...(profile.canEditIdentity
            ? { username: username.trim().toLowerCase(), email: email.trim().toLowerCase() }
            : {}),
          // Always sent, always the complete set — an omitted `socials` means
          // "don't touch them", and clearing the last link has to be able to
          // reach the server as an empty array.
          socials: Object.entries(links).map(([platform, url]) => ({
            platform,
            url: url.trim(),
          })),
        },
        profile.isSelf,
      );
      notify.success("Profile saved.");
      onSaved();
    } catch (err) {
      // A handle or an address the server already knows is a FIELD problem, so
      // it lands on that field rather than in a generic failure notice.
      const rule =
        err instanceof GraphQLError
          ? PROFILE_SERVER_FIELDS.find((r) => r.match.test(err.message))
          : undefined;
      const { message, reference } = friendlyMessage(err);
      if (rule) {
        setErrors({ [rule.field]: message });
        notify.error(message, { title: "Check this field" });
      } else {
        notify.error(message, { reference: reference ?? undefined });
      }
    } finally {
      setBusy(false);
    }
  };

  const avatarField = (
    <AvatarField value={avatar} onChange={setAvatar} disabled={ro} profile={profile} />
  );

  return (
    <div className="space-y-4">
      {(section === "all" || section === "identity") && (
      <Section
        title="Identity"
        hint={
          profile.canEditIdentity
            ? "The handle and the email address are the account's identity — changing them is logged."
            : "The handle and the email address can only be changed by an administrator."
        }
      >
        {section === "all" && avatarField}

        <TextField
          label="First name"
          name="firstName"
          required
          value={firstName}
          onChange={setFirstName}
          disabled={ro}
          error={errors.firstName}
          maxLength={120}
        />
        <TextField
          label="Last name"
          name="lastName"
          required
          value={lastName}
          onChange={setLastName}
          disabled={ro}
          error={errors.lastName}
          maxLength={120}
        />

        <TextField
          label="Username"
          name="username"
          value={username}
          onChange={(v) => setUsername(v.toLowerCase())}
          // Locked for its owner, open to an admin. `disabled` rather than
          // `readOnly` so the control is skipped by tabbing and announced as
          // unavailable, instead of inviting a caret that cannot type.
          disabled={ro || !profile.canEditIdentity}
          error={errors.username}
          hint={profile.canEditIdentity ? "Lowercase, unique." : "Read-only."}
          maxLength={60}
        />
        <TextField
          label="Email"
          name="email"
          mode="email"
          value={email}
          onChange={setEmail}
          disabled={ro || !profile.canEditIdentity}
          error={errors.email}
          hint={profile.canEditIdentity ? "Unique." : "Read-only."}
          maxLength={191}
        />

        <TextField
          label="Phone"
          mode="tel"
          value={phone}
          onChange={setPhone}
          disabled={ro}
          maxLength={32}
        />
        <TextField
          label="Country"
          value={countryCode}
          onChange={(v) => setCountryCode(v.toUpperCase().slice(0, 2))}
          disabled={ro}
          hint="ISO code, e.g. MA"
          maxLength={2}
        />
        <TextField
          label="Store name"
          wide
          value={storeName}
          onChange={setStoreName}
          disabled={ro}
          hint="Shown next to the handle on the preview. Optional."
          maxLength={191}
        />
      </Section>
      )}

      {(section === "all" || section === "avatar-social") && (
      <Section
        title={section === "avatar-social" ? "Avatar & social links" : "Social links"}
        hint="Only the networks you fill in appear on the profile — a blank field shows no icon at all."
      >
        {section === "avatar-social" && avatarField}
        {platforms.map((p) => (
          <SocialField
            key={p.key}
            platform={p}
            value={links[p.key] ?? ""}
            disabled={ro}
            onChange={(v) => setLinks((s) => ({ ...s, [p.key]: v }))}
          />
        ))}
        {platforms.length === 0 && (
          <p className="text-sm text-[var(--text-muted)] sm:col-span-2">
            Loading networks…
          </p>
        )}
      </Section>
      )}

      {!ro && (
        <div className="flex justify-end gap-2">
          <Button size="sm" onClick={() => void save()} disabled={busy}>
            {busy && <Spinner />}
            Save changes
          </Button>
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-xs)]">
      <h2 className="font-display text-base font-bold text-[var(--text-strong)]">
        {title}
      </h2>
      {hint && <p className="mt-1 text-xs text-[var(--text-muted)]">{hint}</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

/**
 * One social link, with its icon in the field.
 *
 * NOT `MediaInput`'s two-mode design and not a plain TextField: the icon is
 * what makes a column of near-identical URL boxes readable, and it is the same
 * glyph the preview will show — so what you fill in and what appears are
 * visibly the same thing.
 */
function SocialField({
  platform,
  value,
  onChange,
  disabled,
}: {
  platform: SocialPlatformOption;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <FieldShell
      label={platform.label}
      hint={
        platform.hosts.length > 0
          ? `Must be on ${platform.hosts[0]}`
          : "Any address"
      }
    >
      <span className="relative flex items-center">
        <span
          className={`pointer-events-none absolute start-3 ${
            value.trim() ? "text-[var(--color-primary)]" : "text-[var(--text-muted)]"
          }`}
        >
          <SocialIcon platform={platform.key} />
        </span>
        <input
          className={`${fieldClass} ps-10`}
          value={value}
          disabled={disabled}
          placeholder={
            platform.hosts.length > 0 ? `https://${platform.hosts[0]}/…` : "https://…"
          }
          onChange={(e) => onChange(e.target.value)}
        />
      </span>
    </FieldShell>
  );
}

/**
 * The picture: preview, upload, remove.
 *
 * It writes a URL into the form's state and NOTHING ELSE — the profile save
 * owns the column. An upload the user then abandons therefore leaves an
 * orphaned file rather than a changed account, which is the right way round.
 */
function AvatarField({
  value,
  onChange,
  disabled,
  profile,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  profile: UserProfile;
}) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = React.useState(false);

  const send = async (file: File): Promise<void> => {
    setBusy(true);
    try {
      onChange(await uploadAvatar(file));
    } catch (e) {
      // Local failure, and the existing value SURVIVES it. Losing a picture
      // that was already there to a network blip is worse than the blip.
      notify.error(e instanceof Error ? e.message : "The upload failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <FieldShell label="Avatar" wide group hint="JPG, PNG or WebP. 2MB maximum.">
      <div className="flex items-center gap-4">
        <Avatar
          src={value}
          firstName={profile.firstName}
          lastName={profile.lastName}
          username={profile.username}
          size={72}
        />
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void send(f);
            // Reset so choosing the SAME file twice still fires onChange.
            e.target.value = "";
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={disabled || busy}
            onClick={() => inputRef.current?.click()}
          >
            {busy && <Spinner />}
            {value ? "Replace" : "Upload"}
          </Button>
          {value && (
            <Button
              size="sm"
              variant="ghost"
              disabled={disabled || busy}
              onClick={() => onChange("")}
            >
              Remove
            </Button>
          )}
        </div>
      </div>
    </FieldShell>
  );
}
