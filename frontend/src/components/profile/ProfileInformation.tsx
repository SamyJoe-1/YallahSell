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
import { SocialIcon } from "./social-icons";
import { ProfileMediaField } from "./ProfileMediaField";
import { PhoneField } from "@/components/orders/PhoneField";
import { checkPhone } from "@/lib/api/auth";
import {
  INVALID_PHONE,
  sanitizePhoneInput,
  splitForField,
  usePhoneCheck,
} from "@/lib/phone/usePhoneCheck";
import { WORLD_DIAL_CODES } from "@/lib/world-dial-codes";
import { Select, type SelectOption } from "@/components/ui/Select";
import { COUNTRIES } from "@/lib/countries";
import { changeMyPassword } from "@/lib/api/auth";
import {
  fetchSocialPlatforms,
  saveProfile,
  type SocialPlatformOption,
  type UserProfile,
} from "@/lib/api/profile";
import { useRefreshDashboardUser } from "@/components/shell/DashboardShell";

/**
 * Split a stored phone string into dial code + subscriber number.
 *
 * Three cases:
 *   "+96612345678" → code "966", number "12345678"   (new format with prefix)
 *   "12345678"     → code from countryCode fallback   (legacy, no prefix)
 *   ""             → code from countryCode fallback   (not set yet)
 *
 * `countryCode` (ISO-3166 alpha-2, e.g. "MA") is used as a fallback when the
 * stored value has no "+" — it finds the matching dial code so the picker is
 * pre-selected instead of showing "+—".
 */
function splitPhone(
  stored: string,
  countryCode?: string | null,
): { code: string; number: string } {
  const sorted = [...WORLD_DIAL_CODES].sort(
    (a, b) => b.phoneCode.length - a.phoneCode.length,
  );

  if (stored.startsWith("+")) {
    const digits = stored.slice(1);
    for (const c of sorted) {
      if (digits.startsWith(c.phoneCode)) {
        return { code: c.phoneCode, number: digits.slice(c.phoneCode.length) };
      }
    }
    return { code: "", number: digits };
  }

  // No "+" prefix — use the profile's country code to pick a default dial code.
  const fallback = countryCode
    ? (WORLD_DIAL_CODES.find(
        (c) => c.code.toUpperCase() === countryCode.toUpperCase(),
      )?.phoneCode ?? "")
    : "";
  return { code: fallback, number: stored };
}

interface ProfileValues extends Record<string, unknown> {
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  phone: string;
  countryCode: string;
  timezone: string;
  storeName: string;
}

/** Same default the API assigns (backend common/datetime/country-timezone.ts). */
const DEFAULT_TIMEZONE = "Africa/Cairo";

const countryOptions: SelectOption[] = COUNTRIES.map((c) => ({
  value: c.code,
  label: c.name,
}));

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
    timezone: { label: "Timezone", rules: [] },
    storeName: { label: "Store name", rules: [maxLength(120)] },
  };
}

const PROFILE_SERVER_FIELDS: Array<ServerFieldRule<ProfileValues>> = [
  { match: /handle .* is taken/i, field: "username" },
  { match: /is already registered|email .* (taken|in use)/i, field: "email" },
  { match: /not a valid phone number/i, field: "phone" },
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
  viewHref,
}: {
  profile: UserProfile;
  /** Refetch — the parent owns the loaded profile, so it must be told. */
  onSaved: () => void;
  section?: "all" | "identity" | "avatar-social";
  viewHref?: string;
}) {
  const ro = !profile.canEdit;

  const [firstName, setFirstName] = React.useState(profile.firstName ?? "");
  const [lastName, setLastName] = React.useState(profile.lastName ?? "");
  const [username, setUsername] = React.useState(profile.username);
  const [email, setEmail] = React.useState(profile.email ?? "");
  const [phoneCode, setPhoneCode] = React.useState(
    () => splitPhone(profile.phone ?? "", profile.countryCode).code,
  );
  const [phoneNumber, setPhoneNumber] = React.useState(
    () => splitPhone(profile.phone ?? "", profile.countryCode).number,
  );
  const [countryCode, setCountryCode] = React.useState(profile.countryCode ?? "");
  // Same live server check as register: 1s after typing stops; a valid number
  // is rewritten to its clean local part (code switched if needed).
  const phoneCheck = usePhoneCheck(phoneNumber, phoneCode, countryCode, 1000, (r) => {
    if (!r.ok || !r.e164 || !r.callingCode) return;
    const next = splitForField(r.e164, r.callingCode, r.country, phoneCode);
    if (next.code !== phoneCode) setPhoneCode(next.code);
    if (next.local !== phoneNumber) setPhoneNumber(next.local);
  });
  /** The stored phone, untouched — a legacy value is not re-validated (the
   *  server keeps it as-is too), so an unrelated edit is never blocked. */
  const phoneUnchanged =
    !!profile.phone &&
    profile.phone === (phoneCode ? `+${phoneCode}${phoneNumber.trim()}` : phoneNumber.trim());
  const phoneLiveInvalid = !!phoneCheck.result && !phoneCheck.result.ok && !phoneUnchanged;
  const [timezone, setTimezone] = React.useState(profile.timezone ?? DEFAULT_TIMEZONE);
  const [avatar, setAvatar] = React.useState(profile.avatar ?? "");
  const [banner, setBanner] = React.useState(profile.banner ?? "");
  const [storeName, setStoreName] = React.useState(profile.storeName ?? "");

  // Password-change state (own account only)
  const [pwOld, setPwOld] = React.useState("");
  const [pwNew, setPwNew] = React.useState("");
  const [pwConfirm, setPwConfirm] = React.useState("");
  const [pwErrors, setPwErrors] = React.useState<{
    old?: string;
    new?: string;
    confirm?: string;
  }>({});

  /** platform key → url. The form's working copy of the whole set. */
  const [links, setLinks] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(profile.socials.map((s) => [s.platform, s.url])),
  );

  const [platforms, setPlatforms] = React.useState<SocialPlatformOption[]>([]);
  const refreshDashboardUser = useRefreshDashboardUser();
  const [busy, setBusy] = React.useState(false);
  const [socialBusy, setSocialBusy] = React.useState(false);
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
    const split = splitPhone(profile.phone ?? "", profile.countryCode);
    setPhoneCode(split.code);
    setPhoneNumber(split.number);
    setCountryCode(profile.countryCode ?? "");
    setTimezone(profile.timezone ?? DEFAULT_TIMEZONE);
    setAvatar(profile.avatar ?? "");
    setBanner(profile.banner ?? "");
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

  const saveIdentity = async (): Promise<void> => {
    const phone = phoneCode ? `+${phoneCode}${phoneNumber.trim()}` : phoneNumber.trim();
    const found = validateValues(buildProfileSchema(profile.canEditIdentity), {
      firstName,
      lastName,
      username,
      email,
      phone,
      countryCode,
      timezone,
      storeName,
    });
    setErrors(failuresToErrors(found));

    // Validate password fields only when user is changing the password
    const changingPassword = profile.isSelf && pwNew.trim().length > 0;
    const pwErrs: typeof pwErrors = {};
    if (changingPassword) {
      if (!pwOld.trim()) pwErrs.old = "Required";
      if (!pwNew.trim()) pwErrs.new = "Required";
      if (!pwConfirm.trim()) pwErrs.confirm = "Required";
      else if (pwNew !== pwConfirm) pwErrs.confirm = "Passwords do not match";
    }
    setPwErrors(pwErrs);

    if (!reportValidation(found) || Object.keys(pwErrs).length) return;

    setBusy(true);
    try {
      // Phone checked on every save, before the mutation is sent.
      const rawPhone = phoneNumber.trim();
      if (rawPhone && !phoneUnchanged) {
        const pc = await checkPhone({
          phone: rawPhone,
          dialCode: phoneCode || undefined,
          countryCode: countryCode || undefined,
        });
        if (!pc.ok) {
          setErrors((e) => ({ ...e, phone: INVALID_PHONE }));
          notify.error(INVALID_PHONE, { title: "Check this field" });
          return;
        }
      }
      await saveProfile(
        {
          ...(profile.isSelf ? {} : { userId: profile.id }),
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          // Always sent: "" means "cleared". Omitted = keep (see the backend);
          // only the social-links save omits these.
          phone: phoneNumber.trim(),
          phoneDialCode: phoneNumber.trim() && phoneCode ? phoneCode : undefined,
          avatar: avatar.trim(),
          banner: banner.trim(),
          countryCode: countryCode.trim().toUpperCase(),
          timezone: timezone.trim() || undefined,
          storeName: storeName.trim(),
          ...(profile.canEditIdentity
            ? { username: username.trim().toLowerCase(), email: email.trim().toLowerCase() }
            : {}),
        },
        profile.isSelf,
      );

      if (changingPassword) {
        try {
          await changeMyPassword(pwOld, pwNew);
          setPwOld("");
          setPwNew("");
          setPwConfirm("");
          setPwErrors({});
        } catch (err) {
          const { message } = friendlyMessage(err);
          if (/current password/i.test(message)) {
            setPwErrors({ old: message });
          } else {
            notify.error(message);
          }
          // Profile was already saved — still call onSaved
        }
      }

      notify.success("Profile saved.");
      refreshDashboardUser();
      onSaved();
    } catch (err) {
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

  const saveSocials = async (): Promise<void> => {
    setSocialBusy(true);
    try {
      await saveProfile(
        {
          ...(profile.isSelf ? {} : { userId: profile.id }),
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          socials: Object.entries(links).map(([platform, url]) => ({
            platform,
            url: url.trim(),
          })),
        },
        profile.isSelf,
      );
      notify.success("Social links saved.");
      onSaved();
    } catch (err) {
      const { message, reference } = friendlyMessage(err);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setSocialBusy(false);
    }
  };

  /**
   * ONE instance, rendered into whichever section is on screen — never two.
   * Both the identity layout (`/account`) and the split layout (the admin edit
   * page) show it, and a second mounted copy would hold a second copy of
   * `avatar`/`banner`: uploading on one tab and saving from the other would
   * silently publish the stale pair.
   */
  const mediaField = (
    <ProfileMediaField
      avatar={avatar}
      banner={banner}
      onAvatarChange={setAvatar}
      onBannerChange={setBanner}
      username={profile.username}
      firstName={profile.firstName}
      lastName={profile.lastName}
      disabled={ro}
      viewHref={viewHref}
    />
  );

  return (
    <div className="space-y-4">
      {(section === "all" || section === "identity") && (
        <Section>
          {section === "all" && <div className="sm:col-span-2">{mediaField}</div>}

          {/* Col 1: First Name + Last Name side by side | Col 2: Username + Email stacked */}
          <div className="grid grid-cols-2 gap-2">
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
          </div>
          <div className="grid grid-cols-2 gap-2">
            <TextField
              label="Username"
              name="username"
              value={username}
              onChange={(v) => setUsername(v.toLowerCase())}
              disabled={ro || !profile.canEditIdentity}
              error={errors.username}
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
              maxLength={191}
            />
          </div>

          {/* Country + Timezone (both in same column, side by side inside) */}
          <div className="grid grid-cols-2 gap-2">
            <FieldShell label="Country">
              <Select
                options={countryOptions}
                value={countryOptions.find((o) => o.value === countryCode) ?? null}
                onChange={(v) => setCountryCode((v as SelectOption | null)?.value ?? "")}
                placeholder="Select country"
                isSearchable
                isDisabled={ro}
              />
            </FieldShell>
            <FieldShell label="Timezone">
              <TimezoneSelect value={timezone} onChange={setTimezone} disabled={ro} />
            </FieldShell>
          </div>

          {/* Phone row */}
          <FieldShell
            label="Phone"
            error={errors.phone || (phoneLiveInvalid ? INVALID_PHONE : undefined)}
          >
            <PhoneField
              code={phoneCode}
              phone={phoneNumber}
              codes={WORLD_DIAL_CODES}
              showCountryName
              disabled={ro}
              onCodeChange={setPhoneCode}
              onPhoneChange={(v) => {
                setErrors((e) => (e.phone ? { ...e, phone: "" } : e));
                setPhoneNumber(sanitizePhoneInput(v));
              }}
            />
          </FieldShell>

          {/* Password row — own account only */}
          {profile.isSelf && (section === "all" || section === "identity") && (
            <>
              <PasswordField
                label="Current password *"
                labelRight={
                  <a
                    href="/forgot-password"
                    className="text-xs text-[var(--text-muted)] underline underline-offset-2 hover:text-[var(--text-body)]"
                  >
                    Forgot password?
                  </a>
                }
                value={pwOld}
                onChange={setPwOld}
                error={pwErrors.old}
                disabled={busy}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <PasswordField
                  label="New password *"
                  value={pwNew}
                  onChange={setPwNew}
                  error={pwErrors.new}
                  disabled={busy}
                />
                <PasswordField
                  label="Retype password *"
                  value={pwConfirm}
                  onChange={setPwConfirm}
                  error={pwErrors.confirm}
                  disabled={busy}
                />
              </div>
            </>
          )}

          {/* Save row */}
          {!ro && (
            <div className="sm:col-span-2 flex justify-center pt-1">
              <Button size="sm" onClick={() => void saveIdentity()} disabled={busy}>
                {busy && <Spinner />}
                Save
              </Button>
            </div>
          )}
        </Section>
      )}

      {(section === "all" || section === "avatar-social") && (
        <Section
          title={section === "avatar-social" ? "Avatar & social links" : "Social links"}
        >
          {section === "avatar-social" && mediaField}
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
          {!ro && (
            <div className="sm:col-span-2 flex justify-center pt-1">
              <Button size="sm" onClick={() => void saveSocials()} disabled={socialBusy}>
                {socialBusy && <Spinner />}
                Save social links
              </Button>
            </div>
          )}
        </Section>
      )}
    </div>
  );
}

function Section({
  title,
  hint,
  children,
}: {
  title?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-xs)]">
      {title && <h2 className="font-display text-base font-bold text-[var(--text-strong)]">
        {title}
      </h2>}
      {hint && <p className="mt-1 text-xs text-[var(--text-muted)]">{hint}</p>}
      <div className="mt-4 grid gap-2 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function PasswordField({
  label,
  labelRight,
  value,
  onChange,
  error,
  hint,
  disabled,
}: {
  label: string;
  labelRight?: React.ReactNode;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  hint?: string;
  disabled?: boolean;
}) {
  const [show, setShow] = React.useState(false);
  return (
    <FieldShell label={label} labelRight={labelRight} error={error} hint={hint}>
      <span className="relative flex items-center">
        <input
          type={show ? "text" : "password"}
          value={value}
          disabled={disabled}
          autoComplete="current-password"
          onChange={(e) => onChange(e.target.value)}
          className={`${fieldClass} pe-9`}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setShow((v) => !v)}
          className="absolute end-2.5 text-[var(--text-muted)] hover:text-[var(--text)]"
          aria-label={show ? "Hide" : "Show"}
        >
          {show ? (
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24M1 1l22 22"/>
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
              <circle cx="12" cy="12" r="3"/>
            </svg>
          )}
        </button>
      </span>
    </FieldShell>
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
    <FieldShell label={platform.label}>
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
 * Timezone selector — IANA format (e.g., 'Africa/Cairo').
 * UTC always appears first so user can see current default.
 */
function TimezoneSelect({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const timezones = React.useMemo(() => {
    try {
      const supported = Intl.supportedValuesOf("timeZone");
      // Default zone first, UTC right after it, then the rest alphabetically.
      // (`supportedValuesOf` omits "UTC", so it is added by hand.)
      const rest = supported
        .filter((tz) => tz !== DEFAULT_TIMEZONE && tz !== "UTC")
        .sort();
      return [
        { value: DEFAULT_TIMEZONE, label: `${DEFAULT_TIMEZONE} (default)` },
        { value: "UTC", label: "UTC" },
        ...rest.map((tz) => ({ value: tz, label: tz })),
      ];
    } catch {
      // Fallback if Intl API not supported
      return [
        { value: DEFAULT_TIMEZONE, label: `${DEFAULT_TIMEZONE} (default)` },
        { value: "UTC", label: "UTC" },
      ];
    }
  }, []);

  return (
    <Select
      options={timezones}
      value={timezones.find((o) => o.value === value) ?? null}
      onChange={(v) => onChange((v as SelectOption | null)?.value ?? DEFAULT_TIMEZONE)}
      placeholder="Select timezone"
      isSearchable
      isDisabled={disabled}
      maxMenuHeight={250}
    />
  );
}
