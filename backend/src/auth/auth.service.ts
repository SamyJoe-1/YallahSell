import { REFERRAL_INDEX_KEY } from '../wallet/referral-index.service';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AuthEvent,
  OtpPurpose,
  Prisma,
  User,
  UserStatus,
} from '@prisma/client';
import * as argon2 from 'argon2';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { OtpService } from '../otp/otp.service';
import { AuthzService } from '../authz/authz.service';
import { CacheService } from '../cache/cache.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SignalsService } from '../signals/signals.service';
import { ActivityService } from '../activity/activity.service';
import { TokenService, RequestMeta } from './token.service';
import { GoogleService } from './google.service';
import { AuthThrottleService } from './auth-throttle.service';
import { MailService } from '../mail/mail.service';
import {
  accessLinkRedisKey,
  hashAccessToken,
} from './access-link';
import {
  LegacyCredentialMatch,
  LegacyLinkService,
} from '../legacy-link/legacy-link.service';
import { AppException } from '../common/errors/app.exception';
import { AGENCY_MAX_MEMBERS } from '../scope/merchant-scope.service';
import { DEFAULT_TIMEZONE, timezoneForCountry } from '../common/datetime/country-timezone';
import { ErrorCode } from '../common/errors/error-codes';
import { normalizePhone } from '../common/phone/phone-normalizer';
import { requireValidPhone } from '../common/phone/phone.guard';
import {
  AdditionalInfoInput,
  CompleteProfileInput,
  GoogleLoginInput,
  IdentityInput,
  LoginInput,
  PhoneCheckInput,
  RegisterInput,
  ResetPasswordInput,
  VerifyEmailInput,
  VerifyLoginOtpInput,
} from './dto/auth.inputs';
import {
  AuthPayload,
  AuthUser,
  LoginResult,
  PhoneCheck,
  RegisterResult,
  SessionModel,
} from './models/auth.models';

const REG_TOKEN_PURPOSE = 'registration';
const LOGIN_2FA_PURPOSE = 'login_2fa';
const DEFAULT_USER_ROLE_KEY = 'merchant';
const MAX_KYC_BYTES = 8 * 1024 * 1024;

type UserWithRole = Prisma.UserGetPayload<{ include: { role: true } }>;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly otp: OtpService,
    private readonly authz: AuthzService,
    private readonly notifications: NotificationsService,
    private readonly signals: SignalsService,
    private readonly google: GoogleService,
    private readonly throttle: AuthThrottleService,
    private readonly config: ConfigService,
    private readonly cache: CacheService,
    private readonly legacyLink: LegacyLinkService,
    private readonly mail: MailService,
    private readonly activity: ActivityService,
  ) {}

  /**
   * 24h.
   *
   * `me()` is on the critical path of EVERY dashboard page load, so a 120s TTL
   * meant that a few minutes of idleness cost the next navigation a full
   * user-row + permission resolution against MySQL before the resolver even
   * started. That is the "instant, instant, then suddenly a second again"
   * behaviour, and it was self-inflicted: the underlying row changes on the
   * order of days, not minutes.
   *
   * Every mutation that can invalidate this already does — `updateProfile`
   * (below), `ProfileService.invalidate`, and the admin user edit
   * (`AdminCrudService`) all delete this exact key, and a role change orphans
   * it via the shared `authz` version. Not longer than 24h because a snapshot
   * carrying permissions must not outlive a missed invalidation by more than a
   * day.
   */
  private static readonly ME_TTL_SEC = 86_400;

  /**
   * me() cache key shares the authz namespace version: a role/permission
   * edit bumps the version and orphans BOTH the permission sets and every
   * cached me() snapshot in one atomic INCR (they embed permissions).
   */
  private async meKey(userId: bigint): Promise<string> {
    const v = await this.cache.version('authz');
    return `auth:v${v}:me:u${userId}`;
  }

  /** Call after any write to the users row (profile/status/role changes). */
  private async invalidateMe(userId: bigint): Promise<void> {
    await this.cache.del(await this.meKey(userId));
  }

  /**
   * Holds a just-registered user's `?ref=CODE` between `register()` and
   * whichever call first completes their session (`finalizeLogin` — instantly
   * in mode 2, or after `verifyEmail` in mode 1). Redis-only: the code is
   * resolved against the `referrals` table on the legacy app, never here —
   * see LegacyLinkService and LinkLoginController::consume. Single-use
   * (getDel), same lifetime as the registration token.
   */
  private pendingRefKey(userId: bigint): string {
    return `auth:pendingRef:u${userId}`;
  }

  /**
   * Local counterpart to the legacy `?ref=` bridge above — only consulted
   * while `legacyLink.enabled` is false. `referral_codes` is a hand-curated
   * allow-list (the owner inserts rows directly in the database for specific
   * people, no admin UI/generator), so a miss is a normal outcome: the code
   * was never issued, not an error. Returns the code owner's id, or null.
   */
  /**
   * 127 — membership via the agency link. Only an ACTIVE agency, and only below
   * AGENCY_MAX_MEMBERS (an at-cap agency simply stops auto-enrolling; the
   * signup itself still succeeds). Racy by one at the very cap — acceptable:
   * the hard cap is enforced under a row lock on the staff/agency write paths,
   * and the scope loader truncates defensively.
   */
  private async resolveAgency(ownerId: bigint): Promise<bigint | null> {
    const agency = await this.prisma.agency.findUnique({
      where: { userId: ownerId },
      select: { active: true },
    });
    if (!agency?.active) return null;
    const count = await this.prisma.user.count({
      where: { agencyId: ownerId, deletedAt: null },
    });
    return count < AGENCY_MAX_MEMBERS ? ownerId : null;
  }

  private async resolveReferrer(code: string): Promise<bigint | null> {
    const referral = await this.prisma.referralCode.findUnique({
      where: { code },
      select: { ownerUserId: true },
    });
    return referral?.ownerUserId ?? null;
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private maskEmail(email: string): string {
    const [name, domain] = email.split('@');
    const head = name.slice(0, 2);
    return `${head}${'*'.repeat(Math.max(1, name.length - 2))}@${domain}`;
  }

  private async mapUser(
    user: UserWithRole,
    permissions?: string[],
  ): Promise<AuthUser> {
    const perms = permissions ?? [
      ...(await this.authz.getEffectivePermissions(user.id)),
    ];
    return {
      id: user.id.toString(),
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      emailVerified: !!user.emailVerifiedAt,
      phone: user.phone ?? undefined,
      countryCode: user.countryCode ?? undefined,
      timezone: user.timezone,
      status: user.status,
      twoFactorEmail: user.twoFactorEmail,
      avatar: user.avatar ?? undefined,
      roleKey: user.role?.key,
      permissions: perms,
      createdAt: user.createdAt,
    };
  }

  private async log(
    userId: bigint | null,
    event: AuthEvent,
    meta: RequestMeta,
    extra?: Record<string, unknown>,
  ): Promise<void> {
    await this.prisma.authLog.create({
      data: {
        userId,
        event,
        ip: meta.ip ?? null,
        userAgent: meta.userAgent?.slice(0, 512) ?? null,
        meta: extra ? (extra as object) : undefined,
      },
    });
  }

  /**
   * A free public handle for a brand-new account, derived from the email's
   * local part.
   *
   * NOBODY IS ASKED FOR ONE AT SIGN-UP, deliberately: a required, unique,
   * permanent field on the registration form is a step people abandon on, and
   * the handle carries no security weight (sign-in is email + password). It is
   * derived here and changed later by an admin if it needs to be.
   *
   * CONCURRENCY. The SELECT below is a hint, not a decision — two people
   * registering `sam@a.com` and `sam@b.com` in the same millisecond both see
   * `sam` free. The unique index is what actually settles it, so the loop
   * retries on the collision rather than trusting its own check (doctrine §5).
   * Bounded at 5 attempts: past that the suffix is random enough that a sixth
   * collision means something else is wrong, and an unbounded loop under
   * contention is a hung request.
   */
  private async allocateUsername(email: string): Promise<string> {
    const base =
      email
        .split('@')[0]
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '')
        .replace(/^[^a-z0-9]+/, '')
        .slice(0, 40) || 'user';

    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate =
        attempt === 0
          ? base
          : `${base}${Math.random().toString(36).slice(2, 6)}`;
      const taken = await this.prisma.user.findUnique({
        where: { username: candidate },
        select: { id: true },
      });
      if (!taken) return candidate;
    }
    // Last resort, collision-free by construction rather than by checking.
    return `${base}${Date.now().toString(36)}`;
  }

  private async defaultRoleId(): Promise<bigint | null> {
    const role = await this.prisma.role.findUnique({
      where: { key: DEFAULT_USER_ROLE_KEY },
      select: { id: true },
    });
    return role?.id ?? null;
  }

  private async finalizeLogin(
    user: UserWithRole,
    meta: RequestMeta,
  ): Promise<AuthPayload> {
    // The single chokepoint every successful auth path funnels through
    // (password login, 2FA verify, Google, legacy first-login). The account
    // kill-switch is checked here so no entry point can forget it — a disabled
    // account never gets a session, whatever door it came in through.
    if (!user.active) {
      throw new AppException(
        ErrorCode.ACCOUNT_DISABLED,
        'Your account is disabled. Contact support.',
      );
    }

    const isNew = await this.tokens.isNewDevice(user.id, meta);
    const issued = await this.tokens.issueSession(user.id, user.roleId, meta);
    await this.log(user.id, AuthEvent.login, meta);
    if (isNew) {
      await this.log(user.id, AuthEvent.new_device, meta);
      await this.notifications.newDeviceLogin(user.id, meta.ip, meta.userAgent);
    }
    const rawRef = await this.cache.getDel(this.pendingRefKey(user.id));
    const legacyLoginUrl = await this.legacyLink.mintUrl({
      userId: user.id.toString(),
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone ?? undefined,
      roleKey: user.role?.key,
      ref: rawRef ? (JSON.parse(rawRef) as string) : undefined,
    });
    return {
      user: await this.mapUser(user),
      tokens: {
        accessToken: issued.accessToken,
        refreshToken: issued.refreshToken,
        accessExpiresIn: issued.accessExpiresIn,
        refreshExpiresAt: issued.refreshExpiresAt,
      },
      legacyLoginUrl: legacyLoginUrl ?? undefined,
    };
  }

  private mimeExt(mime: string): string {
    return (
      {
        'image/png': 'png',
        'image/jpeg': 'jpg',
        'image/webp': 'webp',
        'application/pdf': 'pdf',
      }[mime] ?? 'bin'
    );
  }

  private async saveKycFile(
    userId: bigint,
    kind: string,
    base64: string,
  ): Promise<string> {
    const match = /^data:(.+?);base64,(.*)$/s.exec(base64);
    const mime = match ? match[1] : 'application/octet-stream';
    const data = match ? match[2] : base64;
    const buf = Buffer.from(data, 'base64');
    if (buf.length === 0)
      throw AppException.validation('Uploaded document is empty.');
    if (buf.length > MAX_KYC_BYTES)
      throw AppException.validation('Document too large (max 8MB).');
    const rel = path.posix.join('uploads', 'kyc', userId.toString());
    const dir = path.join(process.cwd(), rel);
    await fs.mkdir(dir, { recursive: true });
    const filename = `${kind}-${Date.now()}.${this.mimeExt(mime)}`;
    await fs.writeFile(path.join(dir, filename), buf);
    return path.posix.join(rel, filename);
  }

  // ── registration ────────────────────────────────────────────────────────────

  /**
   * REGISTRATION_MODE=2 collapses the 4-step wizard into the account form
   * alone: no OTP, no email, account created active and signed in on the spot.
   * See `registrationMode` in config/configuration.ts for the full contract.
   */
  private get instantRegistration(): boolean {
    return this.config.get<1 | 2>('registrationMode') === 2;
  }

  /** See AuthResolver.phoneCheck. 300 checks / 10 min / IP covers debounced
   * typing on the register form; well above any human, cheap to serve. */
  async checkPhone(input: PhoneCheckInput, meta: RequestMeta): Promise<PhoneCheck> {
    await this.throttle.hit('phonecheck:ip', meta.ip, 300, 600);
    const r = normalizePhone({
      raw: input.phone,
      dialCode: input.dialCode,
      country: input.countryCode,
    });
    return r.ok
      ? { ...r, reason: null, message: null }
      : { ok: false, dialCodeSwitched: false, reason: r.reason, message: r.message };
  }

  async register(
    input: RegisterInput,
    meta: RequestMeta,
  ): Promise<RegisterResult> {
    if (!input.acceptTerms)
      throw AppException.validation(
        'You must accept the Terms and Privacy Policy.',
      );

    // Account-creation flood control: 10 sign-ups / hour from one IP. Legit
    // even on shared NAT; well below scripted account farming.
    await this.throttle.hit('register:ip', meta.ip, 10, 3600);

    const email = input.email.trim().toLowerCase();
    // Never trust the client's formatting: the stored phone is always the
    // server-normalized E.164 (`+201007415987`), whatever was typed.
    const phone = requireValidPhone({
      raw: input.phone,
      dialCode: input.phoneDialCode,
      country: input.countryCode,
    });
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw AppException.conflict(
        'An account with this email already exists.',
        { field: 'email' },
      );
    }

    // Only runs while the legacy bridge is enabled — see
    // LegacyLinkService.checkAvailability. Catches what the local
    // `existing` lookup above can't: this app's own `users` table has no
    // notion of the old Laravel app's accounts, but that table's `phone`
    // column is NOT NULL + UNIQUE, so a collision there used to only
    // surface once the link-login handoff tried to create the row and
    // hard-failed.
    const legacyAvailability = await this.legacyLink.checkAvailability({
      phone,
      email,
    });
    if (legacyAvailability?.emailTaken) {
      throw AppException.conflict(
        'An account with this email already exists.',
        { field: 'email' },
      );
    }
    if (legacyAvailability?.phoneTaken) {
      throw AppException.conflict(
        'An account with this phone number already exists.',
        { field: 'phone' },
      );
    }

    const passwordHash = await argon2.hash(input.password);
    const roleId = await this.defaultRoleId();
    const instant = this.instantRegistration;
    // Only resolved locally when the legacy bridge is off — while it's on,
    // `?ref=` keeps flowing to the old app's own `referrals` table below,
    // untouched.
    const referredBy =
      !this.legacyLink.enabled && input.ref?.trim()
        ? await this.resolveReferrer(input.ref.trim())
        : null;
    // 127 — the code's owner is an ACTIVE agency (with room) → the new merchant
    // joins it. Same legacy-bridge gate as referredBy (no ref resolved → null).
    const agencyId =
      referredBy !== null ? await this.resolveAgency(referredBy) : null;

    const user = await this.prisma.user.create({
      data: {
        firstName: input.firstName.trim(),
        lastName: input.lastName.trim(),
        username: await this.allocateUsername(email),
        email,
        phone: phone ?? null,
        countryCode: input.countryCode?.toUpperCase() ?? null,
        timezone: timezoneForCountry(input.countryCode),
        password: passwordHash,
        status: instant ? UserStatus.active : UserStatus.draft,
        twoFactorEmail: !instant,
        roleId,
        referredBy,
        agencyId,
        ...(roleId ? { roles: { create: { roleId } } } : {}),
      },
      include: { role: true },
    });
    // Every admin-side user write bumps `admincount` (AdminCrudService et al.)
    // so the cached Users list picks it up — a public signup creates a users
    // row too and was the one path that never bumped it, so a brand-new
    // account was invisible on /users for up to the 24h TTL while the
    // signals-driven "N new" badge (a separate, uncached path) updated
    // instantly. See AdminReadCacheService's invalidation note.
    await this.cache.bumpVersion('admincount');
    if (agencyId !== null) await this.cache.bumpVersion('agency'); // member list + branding
    await this.cache.bumpVersion('sellrules-private'); // 128 — rules follow the agency
    // 099 — a newly referred merchant must reach the affiliate index before his
    // first delivered order settles.
    if (referredBy !== null) await this.cache.del(REFERRAL_INDEX_KEY);

    if (input.ref?.trim()) {
      // TTL matches the registration token below — the code must survive
      // until whichever step finishes the session actually reads it.
      await this.cache.set(this.pendingRefKey(user.id), input.ref.trim(), 2 * 3600);
    }

    await this.log(user.id, AuthEvent.register, meta, {
      registrationMode: instant ? 2 : 1,
    });
    if (!instant) {
      await this.otp.issue(email, OtpPurpose.email_verify, user.id);
    } else {
      // Mode 2 never waits on (or fails because of) the mail server: the code is
      // confirmed later from /account, which can also send a fresh one.
      void this.otp
        .issue(email, OtpPurpose.email_verify, user.id)
        .catch((e: unknown) =>
          this.logger.warn(`signup verification email failed for user ${user.id}: ${String(e)}`),
        );
    }
    // Issued in both modes: the later steps are hidden in mode 2, not deleted,
    // so a client that still walks them (mismatched frontend) keeps working.
    const registrationToken = await this.tokens.signPurposeToken(
      user.id,
      REG_TOKEN_PURPOSE,
      '2h',
    );

    // Mode 2 only. In mode 1 the account is still `draft` and may never verify
    // its email — announcing an account that does not exist yet is how the
    // users feed fills with ghosts. That path emits from `verifyEmail`, at the
    // moment the account actually becomes real.
    if (instant) this.announceNewUser(user, 'signup');

    return {
      userId: user.id.toString(),
      email,
      registrationToken,
      nextStep: instant ? 'done' : 'additional_info',
      // Present ⇒ the client is already authenticated and must go straight to
      // the dashboard. Absent ⇒ continue the wizard.
      payload: instant ? await this.finalizeLogin(user, meta) : undefined,
    };
  }

  /**
   * Tell the admins a new account exists.
   *
   * `via` is carried because "signed up on the site" and "walked in through
   * Google" and "an old employee's first login on the new stack" are three
   * different facts, and the one thing an admin does with this notification is
   * decide whether the account needs looking at.
   *
   * NO EMAIL AND NO PHONE IN THE BODY. The audience is `users.view`, which does
   * NOT imply `users.viewPii` — those are separate grants precisely so contact
   * details are not readable by everyone who can see the users list. A
   * notification body is a payload like any other, and putting an address in it
   * would route around the permission that exists to protect it. Name, handle,
   * country and role are the non-PII identifiers, and they are enough to find
   * the row.
   */
  private announceNewUser(
    user: UserWithRole,
    via: 'signup' | 'google' | 'legacy',
  ): void {
    // No dedicated notifications page — this is a single truncated line in a
    // 400px offcanvas, competing for space with the title's name. The old
    // legacy label alone ("First sign-in on the new dashboard (existing V1
    // account)") was 58 characters before the username was even appended;
    // country and role got cut off every single time.
    const label =
      via === 'google'
        ? 'Google sign-up'
        : via === 'legacy'
          ? 'V1 first login'
          : 'Signed up';
    void this.notifications.emit({
      type: 'user.registered',
      entityType: 'user',
      entityId: user.id,
      title: `New user · ${user.firstName} ${user.lastName}`.trim(),
      // Handle only. Country and role are real signal but are relegated to
      // `data` rather than crammed onto the line — a click-through detail once
      // there is somewhere to click through TO, not a fourth field racing the
      // name for the same 46 characters today.
      body: `${label} · @${user.username}`,
      data: {
        userId: user.id.toString(),
        username: user.username,
        via,
        countryCode: user.countryCode ?? null,
        role: user.role?.key ?? null,
      },
      // No actor: nobody on the team did this, the person outside did.
    });

    // …and light the Users counter in the sidebar.
    //
    // `record`, not `recordIfExternal`: this method is only ever reached from
    // the three self-service doors (the register form, Google, a V1 account's
    // first login on the new stack). There is no actor to interrogate — the
    // person who did this is not signed in to our dashboard, which is the
    // definition of external. An admin creating a user from the Users page
    // goes through AdminCrudService and never reaches here, which is why that
    // path needs no suppression check: it was never a candidate.
    void this.signals.record('user', {
      entityId: user.id,
      label: `${user.firstName} ${user.lastName}`.trim() || user.username,
      origin: via,
    });
  }

  async saveAdditionalInfo(input: AdditionalInfoInput): Promise<void> {
    const userId = await this.tokens.verifyPurposeToken(
      input.registrationToken,
      REG_TOKEN_PURPOSE,
    );
    await this.prisma.userProfile.upsert({
      where: { userId },
      create: {
        userId,
        storeName: input.storeName ?? null,
        dropshippingExperience: input.dropshippingExperience ?? null,
        mainConcern: input.mainConcern ?? null,
      },
      update: {
        storeName: input.storeName ?? null,
        dropshippingExperience: input.dropshippingExperience ?? null,
        mainConcern: input.mainConcern ?? null,
      },
    });
  }

  async saveIdentity(input: IdentityInput): Promise<void> {
    const userId = await this.tokens.verifyPurposeToken(
      input.registrationToken,
      REG_TOKEN_PURPOSE,
    );
    const frontPath = await this.saveKycFile(
      userId,
      'front',
      input.frontBase64,
    );
    const backPath = input.backBase64
      ? await this.saveKycFile(userId, 'back', input.backBase64)
      : null;
    const selfiePath = input.selfieBase64
      ? await this.saveKycFile(userId, 'selfie', input.selfieBase64)
      : null;

    await this.prisma.userIdentity.create({
      data: { userId, type: input.type, frontPath, backPath, selfiePath },
    });
  }

  async resendEmailOtp(registrationToken: string): Promise<void> {
    const userId = await this.tokens.verifyPurposeToken(
      registrationToken,
      REG_TOKEN_PURPOSE,
    );
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    await this.otp.issue(user.email, OtpPurpose.email_verify, userId);
  }

  async verifyEmail(
    input: VerifyEmailInput,
    meta: RequestMeta,
  ): Promise<AuthPayload> {
    const userId = await this.tokens.verifyPurposeToken(
      input.registrationToken,
      REG_TOKEN_PURPOSE,
    );
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { role: true },
    });

    await this.otp.verify(user.email, OtpPurpose.email_verify, input.code);
    const verified = await this.prisma.user.update({
      where: { id: userId },
      data: { emailVerifiedAt: new Date(), status: UserStatus.active },
      include: { role: true },
    });
    await this.invalidateMe(userId); // users row changed → drop cached me()
    await this.log(userId, AuthEvent.otp_verified, meta);
    // draft → active. THIS is the moment the registration became real, which is
    // why the announcement lives here and not in `register`.
    this.announceNewUser(verified, 'signup');
    return this.finalizeLogin(verified, meta);
  }

  // ── confirm email from /account (signed in) ──
  // Cache policy: nothing cached is read — the users row decides. The write
  // drops me(), the profile snapshot and the admin users lists.

  async sendMyEmailVerification(userId: bigint): Promise<void> {
    await this.throttle.hit('emailconfirm:send', userId.toString(), 5, 3600);
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, emailVerifiedAt: true },
    });
    if (user.emailVerifiedAt) {
      throw AppException.validation('Your email is already verified.');
    }
    await this.otp.issue(user.email, OtpPurpose.email_verify, userId);
  }

  /** Idempotent: a retry after success is a no-op, not an error. */
  async confirmMyEmail(userId: bigint, code: string, meta: RequestMeta): Promise<void> {
    await this.throttle.hit('emailconfirm:verify', userId.toString(), 30, 3600);
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, emailVerifiedAt: true },
    });
    if (user.emailVerifiedAt) return;

    await this.otp.verify(user.email, OtpPurpose.email_verify, code);
    // Conditional writes: only one of two concurrent confirms promotes a draft,
    // and a suspended/banned account is never reactivated by verifying.
    const [, promoted] = await this.prisma.$transaction([
      this.prisma.user.updateMany({
        where: { id: userId, emailVerifiedAt: null },
        data: { emailVerifiedAt: new Date() },
      }),
      this.prisma.user.updateMany({
        where: { id: userId, status: UserStatus.draft },
        data: { status: UserStatus.active },
      }),
    ]);
    const v = await this.cache.version('authz');
    await this.cache.del(`auth:v${v}:me:u${userId}`, `auth:v${v}:profile:u${userId}`);
    await this.cache.bumpVersion('admincount');
    await this.log(userId, AuthEvent.otp_verified, meta);
    if (promoted.count > 0) {
      const row = await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        include: { role: true },
      });
      this.announceNewUser(row, 'signup');
    }
  }

  // ── login (+ email OTP 2FA) ──────────────────────────────────────────────────

  private async findByIdentifier(
    identifier: string,
  ): Promise<UserWithRole | null> {
    const id = identifier.trim();
    return this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: [{ email: id.toLowerCase() }, { phone: id }],
      },
      include: { role: true },
    });
  }

  /**
   * Legacy `role_id` (Laravel) → new `roleKey`. Only the ids we actually know
   * the meaning of are mapped; everything else — including ids we've simply
   * never catalogued yet — lands on the safe, low-privilege default rather
   * than guessing or throwing and locking a real employee out. Extend this as
   * more legacy roles are catalogued (see COMPANY_ROLE/CLICKSHARE_ADMIN/etc.
   * in the old app's .env for the known constants).
   */
  private static readonly LEGACY_ROLE_MAP: Record<number, string> = {
    1: 'super-admin', // CLICKSHARE_ADMIN
  };

  private async legacyRoleId(legacyRoleId: number | null): Promise<bigint | null> {
    const key =
      (legacyRoleId != null && AuthService.LEGACY_ROLE_MAP[legacyRoleId]) ||
      DEFAULT_USER_ROLE_KEY;
    const role = await this.prisma.role.findUnique({
      where: { key },
      select: { id: true },
    });
    return role?.id ?? null;
  }

  /**
   * `existing` is non-null only when a local row already exists but has no
   * local password (a previously legacy-linked account) — in that case it IS
   * the identity, we just re-verified it against the source of truth again.
   * Otherwise this is the first time this identity has ever logged in on the
   * new site: create a local row so it has an id to issue a JWT/session
   * against. `password: null` is deliberate — this account's credential
   * lives in the legacy app, not here, and every future login re-checks it
   * there (see `login` below).
   */
  private async upsertFromLegacy(
    legacy: LegacyCredentialMatch,
    existing: UserWithRole | null,
  ): Promise<UserWithRole> {
    if (existing) return existing;
    const roleId = await this.legacyRoleId(legacy.legacyRoleId);
    const created = await this.prisma.user.create({
      data: {
        firstName: legacy.firstName || 'Clickshare',
        lastName: legacy.lastName || 'User',
        username: await this.allocateUsername(legacy.email),
        email: legacy.email,
        phone: legacy.phone ?? null,
        timezone: DEFAULT_TIMEZONE,
        status: UserStatus.active,
        emailVerifiedAt: new Date(),
        // Already proved identity via the legacy password; don't add an OTP
        // hurdle on top of it for an existing employee's first new-site login.
        twoFactorEmail: false,
        roleId,
        ...(roleId ? { roles: { create: { roleId } } } : {}),
      },
      include: { role: true },
    });
    await this.cache.bumpVersion('admincount');
    this.announceNewUser(created, 'legacy');
    return created;
  }

  async login(input: LoginInput, meta: RequestMeta): Promise<LoginResult> {
    // Brute-force mitigation (defence-in-depth; fails open if Redis is down):
    //  · 30 attempts / 5 min from one IP — single-source flood control.
    //  · 10 WRONG attempts / 15 min against one identifier, cleared on success —
    //    slows targeted credential stuffing without letting one bad password
    //    from an honest user march toward a lockout.
    await this.throttle.hit('login:ip', meta.ip, 30, 300);
    await this.throttle.tooManyFailures('login', input.identifier, 10);

    let user = await this.findByIdentifier(input.identifier);

    if (user && user.password) {
      const ok = await argon2.verify(user.password, input.password);
      if (!ok) {
        await this.throttle.recordFailure('login', input.identifier, 900);
        await this.log(user.id, AuthEvent.login_failed, meta);
        throw new AppException(
          ErrorCode.INVALID_CREDENTIALS,
          'Invalid email or password.',
        );
      }
    } else {
      // No native account, or a legacy-linked one with no local password —
      // the legacy Laravel app is the source of truth for those.
      const legacy = await this.legacyLink.verifyLegacyCredentials(
        input.identifier,
        input.password,
      );
      if (!legacy) {
        await this.throttle.recordFailure('login', input.identifier, 900);
        await this.log(user?.id ?? null, AuthEvent.login_failed, meta, {
          identifier: input.identifier,
        });
        throw new AppException(
          ErrorCode.INVALID_CREDENTIALS,
          'Invalid email or password.',
        );
      }
      user = await this.upsertFromLegacy(legacy, user);
    }

    // Credentials proved good — clear the identifier's failure counter so the
    // next honest login is never charged for earlier typos.
    await this.throttle.clearFailures('login', input.identifier);

    if (
      user.status === UserStatus.suspended ||
      user.status === UserStatus.banned
    ) {
      throw new AppException(
        ErrorCode.ACCOUNT_DISABLED,
        'This account is not allowed to sign in. Contact support.',
      );
    }

    // The admin kill-switch, checked BEFORE the 2FA branch so a disabled
    // account is turned away cleanly instead of being emailed an OTP it can
    // never complete. `finalizeLogin` re-checks it as the funnel backstop.
    if (!user.active) {
      throw new AppException(
        ErrorCode.ACCOUNT_DISABLED,
        'Your account is disabled. Contact support.',
      );
    }

    if (user.twoFactorEmail) {
      await this.otp.issue(user.email, OtpPurpose.login_2fa, user.id);
      await this.log(user.id, AuthEvent.otp_sent, meta);
      const challengeToken = await this.tokens.signPurposeToken(
        user.id,
        LOGIN_2FA_PURPOSE,
        '10m',
      );
      return {
        status: 'OTP_REQUIRED',
        challengeToken,
        otpTarget: this.maskEmail(user.email),
      };
    }

    return {
      status: 'AUTHENTICATED',
      payload: await this.finalizeLogin(user, meta),
    };
  }

  async verifyLoginOtp(
    input: VerifyLoginOtpInput,
    meta: RequestMeta,
  ): Promise<LoginResult> {
    // The OTP itself is attempt-capped per code (OtpService.MAX_ATTEMPTS); this
    // caps how fast someone can churn fresh challenge tokens from one IP.
    await this.throttle.hit('otp:ip', meta.ip, 30, 300);
    const userId = await this.tokens.verifyPurposeToken(
      input.challengeToken,
      LOGIN_2FA_PURPOSE,
    );
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { role: true },
    });
    await this.otp.verify(user.email, OtpPurpose.login_2fa, input.code);
    return {
      status: 'AUTHENTICATED',
      payload: await this.finalizeLogin(user, meta),
    };
  }

  // ── Google ───────────────────────────────────────────────────────────────────

  async loginWithGoogle(
    input: GoogleLoginInput,
    meta: RequestMeta,
  ): Promise<AuthPayload> {
    await this.throttle.hit('google:ip', meta.ip, 30, 300);
    const profile = await this.google.verify(input.idToken);
    const email = profile.email.trim().toLowerCase();

    const link = await this.prisma.userOAuth.findUnique({
      where: {
        provider_providerUserId: {
          provider: 'google',
          providerUserId: profile.providerUserId,
        },
      },
      include: { user: { include: { role: true } } },
    });
    if (link) return this.finalizeLogin(link.user, meta);

    const byEmail = await this.prisma.user.findUnique({
      where: { email },
      include: { role: true },
    });
    if (byEmail) {
      await this.prisma.userOAuth.create({
        data: {
          userId: byEmail.id,
          provider: 'google',
          providerUserId: profile.providerUserId,
          email,
        },
      });
      return this.finalizeLogin(byEmail, meta);
    }

    // New user via Google → email already verified, skip email OTP step.
    const roleId = await this.defaultRoleId();
    const created = await this.prisma.user.create({
      data: {
        firstName: profile.firstName || 'YallahSell',
        lastName: profile.lastName || 'User',
        username: await this.allocateUsername(email),
        email,
        timezone: DEFAULT_TIMEZONE,
        emailVerifiedAt: new Date(),
        status: UserStatus.active,
        twoFactorEmail: true,
        roleId,
        ...(roleId ? { roles: { create: { roleId } } } : {}),
        oauthAccounts: {
          create: {
            provider: 'google',
            providerUserId: profile.providerUserId,
            email,
          },
        },
      },
      include: { role: true },
    });
    await this.cache.bumpVersion('admincount');
    await this.log(created.id, AuthEvent.register, meta, { via: 'google' });
    this.announceNewUser(created, 'google');
    return this.finalizeLogin(created, meta);
  }

  // ── tokens / sessions ─────────────────────────────────────────────────────────

  async refresh(refreshToken: string, meta: RequestMeta) {
    const issued = await this.tokens.rotate(refreshToken, meta);
    await this.log(null, AuthEvent.token_refresh, meta, {
      sessionId: issued.sessionId,
    });
    return {
      accessToken: issued.accessToken,
      refreshToken: issued.refreshToken,
      accessExpiresIn: issued.accessExpiresIn,
      refreshExpiresAt: issued.refreshExpiresAt,
    };
  }

  async logout(refreshToken: string, meta: RequestMeta): Promise<void> {
    await this.tokens.revokeByRawToken(refreshToken);
    await this.log(null, AuthEvent.logout, meta);
  }

  /**
   * Redeem an "Access Link" — the one-time URL an operator with
   * `users.accessLink` minted from the Users list. Signs the caller straight
   * into the target account, bypassing password, 2FA and the new-device gate.
   *
   * It does NOT bypass the kill-switch: a target that has since been disabled,
   * suspended or banned is refused here too (the mint already checked, but the
   * five-minute window is long enough for an admin to flip it).
   *
   * SINGLE USE is enforced on the durable row, not on Redis:
   *   UPDATE access_links SET consumed_at = now()
   *   WHERE token_hash = ? AND consumed_at IS NULL AND expires_at > now()
   * `count === 0` ⇒ already used, expired, or never existed — one message for
   * all three, so a probe learns nothing. The Redis key is burned first
   * (best-effort `GETDEL`) as the fast path; the DB is the authority.
   */
  async redeemAccessLink(
    rawToken: string,
    meta: RequestMeta,
  ): Promise<AuthPayload> {
    // A one-time token is unguessable (32 random bytes), but the redeem door is
    // public — cap probing at 20 tries / 5 min per IP so it cannot be swept.
    await this.throttle.hit('accesslink:ip', meta.ip, 20, 300);
    // Fast path — remove the advisory key. A miss here is not fatal: Redis may
    // be down or the key may have been evicted; the DB update below decides.
    await this.cache.getDel(accessLinkRedisKey(rawToken)).catch(() => null);

    const tokenHash = hashAccessToken(rawToken);
    const now = new Date();
    const consumed = await this.prisma.accessLink.updateMany({
      where: { tokenHash, consumedAt: null, expiresAt: { gt: now } },
      data: {
        consumedAt: now,
        consumedIp: meta.ip ?? null,
        consumedUa: meta.userAgent?.slice(0, 512) ?? null,
      },
    });
    if (consumed.count === 0) {
      throw AppException.unauthenticated(
        'This access link is invalid, already used, or expired.',
      );
    }

    const link = await this.prisma.accessLink.findFirst({
      where: { tokenHash },
      select: { id: true, targetUserId: true, createdBy: true },
    });
    // updateMany just matched exactly one row, so this cannot be null.
    if (!link) {
      throw AppException.unauthenticated('This access link is no longer valid.');
    }

    const user = await this.prisma.user.findFirst({
      where: { id: link.targetUserId, deletedAt: null },
      include: { role: true },
    });
    if (!user) {
      throw AppException.notFound('That account no longer exists.');
    }
    if (
      !user.active ||
      user.status === 'suspended' ||
      user.status === 'banned'
    ) {
      throw new AppException(
        ErrorCode.ACCOUNT_DISABLED,
        'That account is disabled. The access link cannot be used.',
      );
    }

    const issued = await this.tokens.issueSession(user.id, user.roleId, meta);

    const actor = await this.prisma.user.findUnique({
      where: { id: link.createdBy },
      select: { firstName: true, lastName: true, username: true },
    });
    const actorName = actor
      ? `${actor.firstName} ${actor.lastName}`.trim() || `@${actor.username}`
      : `admin #${link.createdBy}`;

    // Label the session so it is recognisable in the target's Sessions list,
    // and link it back to the audit row.
    await this.prisma.userSession.update({
      where: { id: issued.sessionId },
      data: { deviceLabel: `Access link · issued by ${actorName}` },
    });
    await this.prisma.accessLink.update({
      where: { id: link.id },
      data: { sessionId: issued.sessionId },
    });

    await this.log(user.id, AuthEvent.login, meta, {
      via: 'access_link',
      issuedBy: link.createdBy.toString(),
      linkId: link.id.toString(),
    });

    // Staff-visible audit row (the Activity section), distinct from the
    // AuthLog line above: `actorId` is the operator who minted the link, so
    // "who impersonated this account" is answerable from the trail.
    this.activity.record({
      action: 'user.access_link_used',
      entityType: 'user',
      entityId: user.id.toString(),
      entityLabel: user.email,
      summary: `${actorName} signed in as ${user.email} via an access link`,
      actorId: link.createdBy,
    });

    // Tell the account owner — bell + email. `void`: a notification failure
    // must not fail the sign-in.
    void this.notifications.emit({
      type: 'security.access_link',
      entityType: 'user',
      entityId: user.id,
      targets: [user.id],
      title: 'Support signed in to your account',
      body: meta.ip
        ? `A staff member used an access link (from ${meta.ip}). Not expected? Contact support.`
        : 'A staff member used an access link. Not expected? Contact support.',
      data: {
        ip: meta.ip ?? null,
        issuedBy: link.createdBy.toString(),
        at: now.toISOString(),
      },
    });
    void this.mail
      .sendAccessLinkUsed(user.email, actorName, meta.ip)
      .catch((e) =>
        this.logger.error(
          `access-link email to ${user.email} failed: ${
            e instanceof Error ? e.message : String(e)
          }`,
        ),
      );

    return {
      user: await this.mapUser(user),
      tokens: {
        accessToken: issued.accessToken,
        refreshToken: issued.refreshToken,
        accessExpiresIn: issued.accessExpiresIn,
        refreshExpiresAt: issued.refreshExpiresAt,
      },
    };
  }

  async logoutAll(userId: bigint, meta: RequestMeta): Promise<void> {
    await this.tokens.revokeAllForUser(userId);
    await this.log(userId, AuthEvent.logout, meta, { scope: 'all' });
  }

  // ── password reset ─────────────────────────────────────────────────────────

  /**
   * Step 1 — request a reset code. Resolves OK for any well-formed email so
   * account existence is never leaked; the OTP is only actually issued (and
   * emailed) when a matching, non-banned account exists.
   */
  async requestPasswordReset(email: string, meta: RequestMeta): Promise<void> {
    const normalized = email.trim().toLowerCase();
    // Cap reset-email generation: 10/hour per IP and 5/hour per address. Stops
    // using the endpoint as a mail bomb while staying invisible to enumeration
    // (the method resolves OK regardless of whether the account exists).
    await this.throttle.hit('pwreset:ip', meta.ip, 10, 3600);
    await this.throttle.hit('pwreset:email', normalized, 5, 3600);
    const user = await this.prisma.user.findUnique({
      where: { email: normalized },
    });
    if (
      !user ||
      user.deletedAt ||
      !user.active ||
      user.status === UserStatus.banned
    )
      return;

    await this.otp.issue(normalized, OtpPurpose.password_reset, user.id);
    await this.log(user.id, AuthEvent.otp_sent, meta, {
      purpose: 'password_reset',
    });
  }

  /**
   * Step 2 — verify the emailed code (its own screen). Consumes the OTP and
   * returns a short-lived `password_reset` purpose token that the set-password
   * step must present. This keeps the code entry and the new-password form on
   * separate steps while making step 3 unreachable without passing step 2.
   */
  async verifyPasswordResetCode(
    email: string,
    code: string,
    meta: RequestMeta,
  ): Promise<{ resetToken: string }> {
    await this.throttle.hit('pwverify:ip', meta.ip, 30, 300);
    const normalized = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalized },
    });
    if (
      !user ||
      user.deletedAt ||
      !user.active ||
      user.status === UserStatus.banned
    ) {
      // Same error as a wrong code — no account enumeration on this path either.
      throw new AppException(ErrorCode.OTP_INVALID, 'Incorrect code.');
    }

    await this.otp.verify(normalized, OtpPurpose.password_reset, code);
    const resetToken = await this.tokens.signPurposeToken(
      user.id,
      'password_reset',
      '15m',
    );
    await this.log(user.id, AuthEvent.otp_verified, meta, {
      purpose: 'password_reset',
    });
    return { resetToken };
  }

  /**
   * Step 3 — set the new password using the token from step 2. Every existing
   * session is revoked: a password reset must kill any stolen session.
   */
  async resetPassword(
    input: ResetPasswordInput,
    meta: RequestMeta,
  ): Promise<void> {
    const userId = await this.tokens.verifyPurposeToken(
      input.resetToken,
      'password_reset',
    );

    await this.prisma.user.update({
      where: { id: userId },
      data: { password: await argon2.hash(input.newPassword) },
    });
    await this.invalidateMe(userId); // users row changed → drop cached me()
    await this.tokens.revokeAllForUser(userId);
    await this.log(userId, AuthEvent.password_changed, meta, {
      via: 'password_reset',
    });
  }

  /** Authenticated user changes their own password — old password required. */
  async changeMyPassword(
    userId: bigint,
    oldPassword: string,
    newPassword: string,
    meta: RequestMeta,
  ): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.password || !(await argon2.verify(user.password, oldPassword))) {
      throw new AppException(
        ErrorCode.INVALID_CREDENTIALS,
        'Current password is incorrect.',
      );
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { password: await argon2.hash(newPassword) },
    });
    await this.invalidateMe(userId);
    await this.log(userId, AuthEvent.password_changed, meta, { via: 'self' });
  }

  /** Update user's timezone — IANA format (e.g., 'Africa/Cairo'). */
  async updateTimezone(
    userId: bigint,
    timezone: string,
    meta: RequestMeta,
  ): Promise<void> {
    // Validate against supported timezones (in Node 18+)
    const supported = Intl.supportedValuesOf('timeZone');
    if (!supported.includes(timezone)) {
      throw new AppException(
        ErrorCode.VALIDATION_ERROR,
        'Invalid timezone.',
      );
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { timezone },
    });
    await this.invalidateMe(userId);
  }

  /**
   * Fills the country + phone an account arrived without (Google sign-in) and
   * re-derives the timezone from the country — the country is what the
   * timezone, and everything date-bucketed downstream of it, hangs off.
   * Cache: the `me()` snapshot is dropped so the gate lifts on the next read.
   */
  async completeProfile(
    userId: bigint,
    input: CompleteProfileInput,
  ): Promise<void> {
    const countryCode = input.countryCode.trim().toUpperCase();
    // Server-normalized E.164, same rules as register.
    const phone = requireValidPhone({
      raw: input.phone,
      dialCode: input.phoneDialCode,
      country: countryCode,
    });

    const taken = await this.prisma.user.findFirst({
      where: { phone, NOT: { id: userId } },
      select: { id: true },
    });
    if (taken) {
      throw AppException.conflict(
        'An account with this phone number already exists.',
        { field: 'phone' },
      );
    }
    const legacy = await this.legacyLink.checkAvailability({ phone });
    if (legacy?.phoneTaken) {
      throw AppException.conflict(
        'An account with this phone number already exists.',
        { field: 'phone' },
      );
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { countryCode, phone, timezone: timezoneForCountry(countryCode) },
    });
    await this.invalidateMe(userId);
  }

  /** Admin sets any user's password directly — no old password check. */
  async adminSetUserPassword(
    targetId: bigint,
    newPassword: string,
    actorId: bigint,
    meta: RequestMeta,
  ): Promise<void> {
    await this.prisma.user.update({
      where: { id: targetId },
      data: { password: await argon2.hash(newPassword) },
    });
    await this.invalidateMe(targetId);
    // Don't revoke sessions — admin changing a password is usually a support
    // action; the user is expected to log in again with the new one.
    await this.log(targetId, AuthEvent.password_changed, meta, {
      via: 'admin',
      actorId: String(actorId),
    });
  }

  async me(userId: bigint): Promise<AuthUser> {
    // Cache-first (doctrine): the refresh-spammer costs one Redis GET, zero
    // SQL. JSON round-trip stringifies Date — revive before returning so the
    // GraphQL DateTime scalar always receives a Date instance.
    const key = await this.meKey(userId);
    const load = async (): Promise<AuthUser> => {
      const user = await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        include: { role: true },
      });
      return this.mapUser(user);
    };

    let cached = await this.cache.getOrLoad(key, AuthService.ME_TTL_SEC, load);

    // A snapshot written by an OLDER BUILD does not have the fields this build
    // declares non-null, and GraphQL answers that with an internal error rather
    // than a stale name. `username` is the canary for the shape as a whole: it
    // arrived with the profile page, so anything missing it predates every
    // field added alongside. Treated as a miss and rewritten, which costs one
    // query per user once per deploy — cheaper and quieter than remembering to
    // flush `auth.me` by hand on every release.
    if (typeof cached.username !== 'string') {
      cached = await load();
      await this.cache.set(key, cached, AuthService.ME_TTL_SEC);
    }

    return { ...cached, createdAt: new Date(cached.createdAt) };
  }

  async listSessions(userId: bigint): Promise<SessionModel[]> {
    const sessions = await this.prisma.userSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
    });
    return sessions.map((s) => ({
      id: s.id,
      ip: s.ip ?? undefined,
      userAgent: s.userAgent ?? undefined,
      deviceLabel: s.deviceLabel ?? undefined,
      current: false,
      lastUsedAt: s.lastUsedAt,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
    }));
  }

  async revokeSession(userId: bigint, sessionId: string): Promise<void> {
    const session = await this.prisma.userSession.findUnique({
      where: { id: sessionId },
    });
    if (!session || session.userId !== userId)
      throw AppException.notFound('Session not found');
    await this.prisma.userSession.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });
  }
}
