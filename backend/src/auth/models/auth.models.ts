import { Field, ID, ObjectType, registerEnumType } from '@nestjs/graphql';
import { IdentityType } from '@prisma/client';

registerEnumType(IdentityType, { name: 'IdentityType' });

@ObjectType()
export class AuthUser {
  @Field(() => ID) id!: string;
  /** Public handle — what the navbar links to and what "My account" is keyed on. */
  @Field() username!: string;
  @Field() firstName!: string;
  @Field() lastName!: string;
  @Field() email!: string;
  @Field() emailVerified!: boolean;
  @Field({ nullable: true }) phone?: string;
  @Field({ nullable: true }) countryCode?: string;
  @Field() timezone!: string; // IANA timezone (e.g., 'Africa/Cairo'), defaults to 'UTC'
  @Field() status!: string;
  @Field() twoFactorEmail!: boolean;
  @Field({ nullable: true }) avatar?: string;
  @Field({ nullable: true }) roleKey?: string;
  @Field(() => [String]) permissions!: string[];
  @Field() createdAt!: Date;
}

@ObjectType()
export class AuthTokens {
  @Field() accessToken!: string;
  @Field() refreshToken!: string;
  @Field() accessExpiresIn!: string;
  /** Absolute expiry of the (opaque) refresh token — for client diagnostics. */
  @Field({ nullable: true }) refreshExpiresAt?: Date;
}

@ObjectType()
export class AuthPayload {
  @Field(() => AuthUser) user!: AuthUser;
  @Field(() => AuthTokens) tokens!: AuthTokens;
  /**
   * One-time login URL for the old Laravel dashboard (docs/LEGACY_V1_BRIDGE.md).
   * Null when the bridge is disabled (LEGACY_V1_ENABLED=false) — the frontend
   * falls back to the new dashboard when this is absent.
   */
  @Field({ nullable: true }) legacyLoginUrl?: string;
}

/**
 * Login can complete in one step (2FA off) or return an OTP challenge (2FA on).
 * `status` is 'AUTHENTICATED' or 'OTP_REQUIRED'.
 */
@ObjectType()
export class LoginResult {
  @Field() status!: string;
  @Field(() => AuthPayload, { nullable: true }) payload?: AuthPayload;
  @Field({ nullable: true }) challengeToken?: string;
  @Field({ nullable: true }) otpTarget?: string; // masked email
}

@ObjectType()
export class RegisterResult {
  @Field(() => ID) userId!: string;
  @Field() email!: string;
  @Field() registrationToken!: string;
  /** 'additional_info' for the full wizard, 'done' when nothing follows. */
  @Field() nextStep!: string;
  /**
   * Set only when REGISTRATION_MODE=2 (single-step sign-up): the account is
   * already active and this is the same payload `login` would have returned,
   * so the client stores the tokens and lands on the dashboard without ever
   * seeing the business / KYC / OTP steps. Null in the default flow.
   */
  @Field(() => AuthPayload, { nullable: true }) payload?: AuthPayload;
}

@ObjectType()
export class SessionModel {
  @Field(() => ID) id!: string;
  @Field({ nullable: true }) ip?: string;
  @Field({ nullable: true }) userAgent?: string;
  @Field({ nullable: true }) deviceLabel?: string;
  @Field() current!: boolean;
  @Field() lastUsedAt!: Date;
  @Field() createdAt!: Date;
  @Field() expiresAt!: Date;
}

@ObjectType()
export class OkResult {
  @Field() ok!: boolean;
  @Field({ nullable: true }) message?: string;
}

/** Returned by the OTP step of password reset; spent by the set-password step. */
@ObjectType()
export class PasswordResetToken {
  @Field() resetToken!: string;
}

/**
 * Public, unauthenticated client config. GOOGLE_CLIENT_ID is not a secret —
 * Google's Identity Services SDK requires it in the browser — but it is still
 * served from here rather than baked in as NEXT_PUBLIC_ (see api-url.ts) so
 * one frontend build stays correct across environments.
 */
/** Visitor's country from the edge (Cloudflare `CF-IPCountry`); null when unknown. */
@ObjectType()
export class DetectedCountry {
  @Field(() => String, { nullable: true }) countryCode?: string | null;
}

@ObjectType()
export class AuthConfig {
  /** Empty string when Google sign-in isn't configured; the button hides itself. */
  @Field() googleClientId!: string;
}

/** Result of `phoneCheck` — `e164` is exactly what register would store. */
@ObjectType()
export class PhoneCheck {
  @Field() ok!: boolean;
  @Field(() => String, { nullable: true }) e164?: string | null;
  @Field(() => String, { nullable: true }) callingCode?: string | null;
  @Field(() => String, { nullable: true }) nationalNumber?: string | null;
  @Field(() => String, { nullable: true }) country?: string | null;
  /** MOBILE | FIXED_LINE | FIXED_LINE_OR_MOBILE */
  @Field(() => String, { nullable: true }) type?: string | null;
  @Field() dialCodeSwitched!: boolean;
  @Field(() => String, { nullable: true }) reason?: string | null;
  @Field(() => String, { nullable: true }) message?: string | null;
}
