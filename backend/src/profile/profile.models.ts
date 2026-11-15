import { Field, ID, InputType, ObjectType } from '@nestjs/graphql';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { SOCIAL_PLATFORM_KEYS } from './social-platforms';

/**
 * ONE profile shape for three audiences, and the difference between them is
 * carried in the payload rather than in three near-identical types.
 *
 *   • an admin looking at someone else  (`canEdit` true,  `isSelf` false)
 *   • a user looking at their own       (`canEdit` true,  `isSelf` true)
 *   • anyone else with `users.view`     (`canEdit` false)
 *
 * Three types would mean three places to add the next field and one of them
 * forgotten. The FIELD SET is identical; what changes is which fields the
 * server resolves to null and which flags it sets — decided server-side, never
 * by the client hiding things it was nonetheless sent.
 */

@ObjectType('ProfileSocial')
export class ProfileSocialModel {
  /** A key from SOCIAL_PLATFORMS. The UI maps it to an icon. */
  @Field() platform!: string;
  @Field() label!: string;
  @Field() url!: string;
}

@ObjectType('UserProfile')
export class UserProfileModel {
  @Field(() => ID) id!: string;
  /** Public handle. Read-only to its owner; an admin may change it. */
  @Field() username!: string;
  /**
   * PII, nullable for the same reason as on `AdminUserRow`: a viewer without
   * `users.viewPii` never receives the value, rather than receiving it and
   * being asked not to paint it.
   */
  @Field({ nullable: true }) firstName?: string;
  @Field({ nullable: true }) lastName?: string;
  @Field({ nullable: true }) email?: string;
  @Field({ nullable: true }) phone?: string;
  @Field({ nullable: true }) avatar?: string;
  /**
   * The cover image. NOT PII — it is published on the profile card to anyone
   * who may see the profile at all, so it is not masked with the contact
   * details below. Null means "draw the generated cover", which is what the
   * overwhelming majority of rows will do.
   */
  @Field({ nullable: true }) banner?: string;
  @Field({ nullable: true }) countryCode?: string;
  @Field({ nullable: true }) timezone?: string;
  @Field({ nullable: true }) storeName?: string;
  @Field() status!: string;
  @Field() emailVerified!: boolean;
  @Field() phoneVerified!: boolean;
  @Field() twoFactorEmail!: boolean;
  /** Primary role first, as on the users list. Display only. */
  @Field(() => [String]) roleNames!: string[];
  /** ONLY the platforms this user actually filled in. See the model comment. */
  @Field(() => [ProfileSocialModel]) socials!: ProfileSocialModel[];
  @Field() createdAt!: string;

  /** True when the viewer is looking at their own profile. */
  @Field() isSelf!: boolean;
  /** True when the Information tab may save. False ⇒ it renders read-only. */
  @Field() canEdit!: boolean;
  /**
   * True when the viewer may change `username` and `email`.
   *
   * Both are readonly to their owner ON PURPOSE. The handle is what other
   * people have linked to and what audit lines were written against, and the
   * email address is the account-recovery channel — letting the account holder
   * silently repoint either is how a hijacked session becomes a permanent
   * takeover. Changing them is an admin action, with an activity record.
   */
  @Field() canEditIdentity!: boolean;
}

@InputType()
export class ProfileSocialInput {
  @Field()
  @IsString()
  @IsIn(SOCIAL_PLATFORM_KEYS as string[])
  platform!: string;

  /**
   * Empty string DELETES the row. The form always sends every platform it
   * renders, so "cleared the field" and "never had one" arrive identically —
   * and both mean the same thing: no row, no icon.
   */
  @Field() @IsString() @MaxLength(500) url!: string;
}

/**
 * The Information tab's payload.
 *
 * ONE mutation for the whole tab rather than a field-per-mutation: the socials
 * are a SET, and applying them one row at a time means a half-saved profile
 * whenever the third request fails. The service writes the user row and the
 * social set in a single transaction (doctrine §5).
 *
 * `username` and `email` are OPTIONAL here and IGNORED unless the caller holds
 * `users.manage` — the server drops them, it does not merely trust that the
 * client left them out.
 */
@InputType()
export class SaveProfileInput {
  /** Omitted by `updateMyProfile` — that mutation always targets the caller. */
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() userId?: string;

  @Field() @IsString() @MaxLength(120) firstName!: string;
  @Field() @IsString() @MaxLength(120) lastName!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(32) phone?: string;
  /** Selected dial code, digits only. When sent, `phone` is the raw local
   * part and the server normalizes it to E.164 (see `resolvePhoneForSave`). */
  @Field({ nullable: true })
  @IsOptional()
  @Matches(/^[0-9]{1,4}$/, { message: 'phoneDialCode must be 1-4 digits' })
  phoneDialCode?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) avatar?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) banner?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(2) countryCode?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) timezone?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(191) storeName?: string;

  /** Admin-only; silently dropped for anyone else. */
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(60) username?: string;
  /** Admin-only; silently dropped for anyone else. */
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(191) email?: string;

  @Field({ nullable: true }) @IsOptional() @IsBoolean() twoFactorEmail?: boolean;

  @Field(() => [ProfileSocialInput], { nullable: true })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProfileSocialInput)
  socials?: ProfileSocialInput[];
}
