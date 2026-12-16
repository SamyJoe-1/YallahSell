import { Field, InputType } from '@nestjs/graphql';
import { IdentityType } from '@prisma/client';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/; // 8+, upper, lower, digit

@InputType()
export class RegisterInput {
  @Field() @IsString() @IsNotEmpty() @MaxLength(120) firstName!: string;
  @Field() @IsString() @IsNotEmpty() @MaxLength(120) lastName!: string;

  @Field()
  @IsString()
  @IsNotEmpty()
  @Matches(/^[A-Za-z]{2}$/, { message: 'countryCode must be ISO-3166 alpha-2' })
  countryCode!: string;

  @Field()
  @IsString()
  @IsNotEmpty()
  @Matches(/^\+?[0-9]{4,20}$/, { message: 'phone must be a valid number' })
  phone!: string;

  /** Selected dial code, digits only (`20`, `1268`). When sent, `phone` is
   * the raw local part as typed and the server normalizes it to E.164 (see
   * `normalizePhone`). Omitted by older clients that send a full `+…`. */
  @Field({ nullable: true })
  @IsOptional()
  @Matches(/^[0-9]{1,4}$/, { message: 'phoneDialCode must be 1-4 digits' })
  phoneDialCode?: string;

  @Field() @IsEmail() @MaxLength(191) email!: string;

  @Field()
  @Matches(PASSWORD_RULE, {
    message:
      'Password must be at least 8 characters and include upper, lower and a number.',
  })
  password!: string;

  @Field() @IsBoolean() acceptTerms!: boolean;

  /** `?ref=CODE` from the register page. While the legacy bridge is enabled,
   * looked up against `referrals` on the legacy app at bridge time; while it's
   * disabled, looked up locally against `referral_codes` at registration.
   * Either way, an unknown or missing code is not an error. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  ref?: string;
}

@InputType()
export class AdditionalInfoInput {
  @Field() @IsString() @IsNotEmpty() registrationToken!: string;
  @Field({ nullable: true }) @IsOptional() @MaxLength(191) storeName?: string;
  @Field({ nullable: true })
  @IsOptional()
  @MaxLength(40)
  dropshippingExperience?: string;
  @Field({ nullable: true })
  @IsOptional()
  @MaxLength(2000)
  mainConcern?: string;
}

@InputType()
export class IdentityInput {
  @Field() @IsString() @IsNotEmpty() registrationToken!: string;
  @Field(() => IdentityType) @IsEnum(IdentityType) type!: IdentityType;
  // Documents arrive as base64 data (GraphQL-only, no REST upload endpoint).
  @Field() @IsString() @IsNotEmpty() frontBase64!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() backBase64?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() selfieBase64?: string;
}

@InputType()
export class VerifyEmailInput {
  @Field() @IsString() @IsNotEmpty() registrationToken!: string;
  @Field() @IsString() @Length(4, 8) code!: string;
}

@InputType()
export class ConfirmMyEmailInput {
  @Field() @IsString() @Length(4, 8) code!: string;
}

@InputType()
export class ResendEmailOtpInput {
  @Field() @IsString() @IsNotEmpty() registrationToken!: string;
}

@InputType()
export class LoginInput {
  // email or phone
  @Field() @IsString() @IsNotEmpty() identifier!: string;
  @Field() @IsString() @MinLength(1) password!: string;
}

@InputType()
export class VerifyLoginOtpInput {
  @Field() @IsString() @IsNotEmpty() challengeToken!: string;
  @Field() @IsString() @Length(4, 8) code!: string;
}

@InputType()
export class GoogleLoginInput {
  @Field() @IsString() @IsNotEmpty() idToken!: string;
}

@InputType()
export class RequestPasswordResetInput {
  @Field() @IsEmail() @MaxLength(191) email!: string;
}

@InputType()
export class VerifyPasswordResetCodeInput {
  @Field() @IsEmail() @MaxLength(191) email!: string;
  @Field() @IsString() @Length(4, 8) code!: string;
}

@InputType()
export class ResetPasswordInput {
  // Proof that the OTP step was passed (short-lived purpose token).
  @Field() @IsString() @IsNotEmpty() resetToken!: string;

  @Field()
  @Matches(PASSWORD_RULE, {
    message:
      'Password must be at least 8 characters and include upper, lower and a number.',
  })
  newPassword!: string;
}

@InputType()
export class RefreshInput {
  @Field() @IsString() @IsNotEmpty() refreshToken!: string;
}

@InputType()
export class LogoutInput {
  @Field() @IsString() @IsNotEmpty() refreshToken!: string;
}

@InputType()
export class ChangeMyPasswordInput {
  @Field() @IsString() @IsNotEmpty() oldPassword!: string;

  @Field()
  @Matches(PASSWORD_RULE, {
    message:
      'Password must be at least 8 characters and include upper, lower and a number.',
  })
  newPassword!: string;
}

@InputType()
export class AdminSetUserPasswordInput {
  @Field(() => String) @IsString() @IsNotEmpty() userId!: string;

  @Field()
  @Matches(PASSWORD_RULE, {
    message:
      'Password must be at least 8 characters and include upper, lower and a number.',
  })
  newPassword!: string;
}

@InputType()
export class RedeemAccessLinkInput {
  // 64 hex chars (32 random bytes). Bounded so a garbage payload is rejected
  // by validation before it ever reaches a DB lookup.
  @Field() @IsString() @Length(64, 64) token!: string;
}

/**
 * The forced "complete your profile" step for accounts that arrived without a
 * phone / country (Google sign-in hands us an email and nothing else). Same
 * shape and rules as the register form's country + phone.
 */
@InputType()
export class CompleteProfileInput {
  @Field()
  @IsString()
  @IsNotEmpty()
  @Matches(/^[A-Za-z]{2}$/, { message: 'countryCode must be ISO-3166 alpha-2' })
  countryCode!: string;

  @Field()
  @IsString()
  @IsNotEmpty()
  @Matches(/^\+?[0-9]{4,20}$/, { message: 'phone must be a valid number' })
  phone!: string;

  /** Selected dial code, digits only — see RegisterInput.phoneDialCode. */
  @Field({ nullable: true })
  @IsOptional()
  @Matches(/^[0-9]{1,4}$/, { message: 'phoneDialCode must be 1-4 digits' })
  phoneDialCode?: string;
}

@InputType()
export class UpdateUserTimezoneInput {
  @Field()
  @IsString()
  @IsNotEmpty()
  timezone!: string;
}

/** Public phone check (register form live validation + /phone-checker). */
@InputType()
export class PhoneCheckInput {
  @Field() @IsString() @MaxLength(64) phone!: string;

  @Field({ nullable: true })
  @IsOptional()
  @Matches(/^[0-9]{1,4}$/, { message: 'dialCode must be 1-4 digits' })
  dialCode?: string;

  @Field({ nullable: true })
  @IsOptional()
  @Matches(/^[A-Za-z]{2}$/, { message: 'countryCode must be ISO-3166 alpha-2' })
  countryCode?: string;
}
