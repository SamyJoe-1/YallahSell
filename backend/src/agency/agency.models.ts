import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

/** Staff view of one account's agency settings (`/users/[id]/affiliate`). */
@ObjectType()
export class AgencyProfileModel {
  @Field(() => ID) userId!: string;
  /** False until staff enable it. All other fields are then defaults. */
  @Field() isAgency!: boolean;
  @Field() active!: boolean;
  @Field() billingOnAgency!: boolean;
  @Field(() => String, { nullable: true }) logoPath!: string | null;
  @Field(() => String, { nullable: true }) contactDial!: string | null;
  @Field(() => String, { nullable: true }) contactPhone!: string | null;
  @Field(() => Int) memberCount!: number;
  /** The referral code is the branded-URL slug; agency cannot be enabled without one. */
  @Field(() => String, { nullable: true }) code!: string | null;
  @Field(() => Int) maxMembers!: number;
}

@ObjectType()
export class AgencyMemberModel {
  @Field(() => ID) id!: string;
  @Field() name!: string;
  @Field() email!: string;
  @Field(() => String, { nullable: true }) phone!: string | null;
}

@ObjectType()
export class AgencyMemberPage {
  @Field(() => [AgencyMemberModel]) items!: AgencyMemberModel[];
  @Field(() => Int) total!: number;
}

@ObjectType()
export class AgencyAttachResult {
  @Field(() => Int) changed!: number;
  /** Ids that were not changed (already in an agency, not a merchant, cap, …) with a reason. */
  @Field(() => [String]) skipped!: string[];
}

@ObjectType()
export class AgencyOptionModel {
  @Field(() => ID) id!: string;
  @Field() label!: string;
}

/** Public: only what a branded auth page may show. */
@ObjectType()
export class AgencyBrandingModel {
  @Field() name!: string;
  @Field(() => String, { nullable: true }) logoUrl!: string | null;
}

/** Authenticated: the contact a merchant under an agency sees in its sidebar. */
@ObjectType()
export class AgencyContactModel {
  @Field() name!: string;
  @Field(() => String, { nullable: true }) dial!: string | null;
  @Field(() => String, { nullable: true }) phone!: string | null;
}

@InputType()
export class AgencySettingsInput {
  @Field(() => ID)
  @IsString()
  @Matches(/^\d{1,18}$/)
  userId!: string;

  @Field() @IsBoolean() billingOnAgency!: boolean;

  /** `/uploads/agency-logos/<uuid>.<ext>` as returned by `uploadAgencyLogo`; null clears. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Matches(/^\/uploads\/agency-logos\/[A-Za-z0-9._-]+$/, { message: 'Invalid logo path.' })
  logoPath?: string | null;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\+?\d{1,6}$/, { message: 'Invalid dial code.' })
  contactDial?: string | null;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4,20}$/, { message: 'Phone must be 4–20 digits.' })
  contactPhone?: string | null;
}

@InputType()
export class AgencyMembersInput {
  @Field(() => ID)
  @IsString()
  @Matches(/^\d{1,18}$/)
  agencyId!: string;

  @Field(() => [ID])
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @Matches(/^\d{1,18}$/, { each: true })
  userIds!: string[];
}
