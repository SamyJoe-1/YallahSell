import { Field, ID, ObjectType, registerEnumType } from '@nestjs/graphql';
import { IdentityType } from '@prisma/client';

registerEnumType(IdentityType, { name: 'IdentityType' });

@ObjectType()
export class AuthUser {
  @Field(() => ID) id!: string;
  @Field() firstName!: string;
  @Field() lastName!: string;
  @Field() email!: string;
  @Field() emailVerified!: boolean;
  @Field({ nullable: true }) phone?: string;
  @Field({ nullable: true }) countryCode?: string;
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
  @Field() nextStep!: string;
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
