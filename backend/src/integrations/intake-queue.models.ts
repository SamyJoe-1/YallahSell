/**
 * GraphQL surface for the intake queue admin page (047) — the "secret place"
 * where an operator inspects a failed inbound order, reads its attempt log, and
 * retries or deletes it (singly or in bulk).
 *
 * Staff only: every field here can carry a customer's address and a store's
 * raw payload. Guarded by `integrations.viewAll` on the resolver, the same
 * grant that reveals every merchant's connection.
 */
import {
  ArgsType,
  Field,
  ID,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PageInfoModel } from '../admin/admin.models';

export enum IntakeJobStatusGql {
  pending = 'pending',
  retrying = 'retrying',
  dead = 'dead',
  done = 'done',
  /** 155: none of its products are picked on the integration. Stored to be seen, never processed. */
  ignored = 'ignored',
}
registerEnumType(IntakeJobStatusGql, { name: 'IntakeJobStatus' });

export enum IntakeJobSourceGql {
  shopify = 'shopify',
  easy_order = 'easy_order',
  custom = 'custom',
  google_sheet = 'google_sheet',
  excel = 'excel',
  salla = 'salla',
  lightfunnels = 'lightfunnels',
}
registerEnumType(IntakeJobSourceGql, { name: 'IntakeJobSource' });

@ObjectType('IntakeJobAttempt')
export class IntakeJobAttemptModel {
  @Field(() => Int) attempt!: number;
  @Field() at!: string;
  @Field() error!: string;
}

@ObjectType('IntakeJob')
export class IntakeJobModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) integrationId!: string;
  /** The connection's label, for the list — resolved once in the service. */
  @Field(() => String, { nullable: true }) integrationLabel!: string | null;
  /** The connection's owner, rendered via `merchantRef` (PII-aware). */
  @Field(() => ID, { nullable: true }) userId!: string | null;
  @Field(() => String, { nullable: true }) userName!: string | null;
  /** Where the lead came from — the store URL / domain, or the spreadsheet
   *  link for a Google Sheet. NULL when the connection carries none. */
  @Field(() => String, { nullable: true }) sourceUrl!: string | null;
  @Field(() => IntakeJobSourceGql) source!: IntakeJobSourceGql;
  @Field(() => IntakeJobStatusGql) status!: IntakeJobStatusGql;
  @Field() eventId!: string;
  @Field(() => Int) attempts!: number;
  @Field(() => Int) maxAttempts!: number;
  @Field() nextAttemptAt!: string;
  @Field(() => String, { nullable: true }) lastError!: string | null;
  /** The order this job produced, once it succeeded. */
  @Field(() => ID, { nullable: true }) orderId!: string | null;
  @Field() createdAt!: string;
  @Field() updatedAt!: string;
}

@ObjectType('IntakeJobDetail')
export class IntakeJobDetailModel {
  @Field(() => IntakeJobModel) job!: IntakeJobModel;
  /** The exact bytes received, pretty-printed when it parses as JSON. */
  @Field() rawPayload!: string;
  @Field(() => [IntakeJobAttemptModel]) attemptLog!: IntakeJobAttemptModel[];
  /** Allow-listed request headers kept with the delivery. */
  @Field(() => [IntakeJobHeaderModel]) headers!: IntakeJobHeaderModel[];
}

@ObjectType('IntakeJobHeader')
export class IntakeJobHeaderModel {
  @Field() name!: string;
  @Field() value!: string;
}

@ObjectType('IntakeJobPage')
export class IntakeJobPageModel {
  @Field(() => [IntakeJobModel]) rows!: IntakeJobModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
  /** Live tallies for the tab badges — cheap, one grouped count. */
  @Field(() => Int) pendingCount!: number;
  @Field(() => Int) retryingCount!: number;
  @Field(() => Int) deadCount!: number;
}

@ObjectType('IntakeJobActionResult')
export class IntakeJobActionResultModel {
  /** How many rows the action actually moved. */
  @Field(() => Int) affected!: number;
}

@ArgsType()
export class IntakeJobListArgs {
  @Field(() => Int, { defaultValue: 1 })
  @IsInt()
  @Min(1)
  @Max(10_000)
  page: number = 1;

  @Field(() => Int, { defaultValue: 25 })
  @IsInt()
  @Min(1)
  @Max(100)
  perPage: number = 25;

  @Field(() => IntakeJobStatusGql, { nullable: true })
  @IsOptional()
  @IsEnum(IntakeJobStatusGql)
  status?: IntakeJobStatusGql;

  @Field(() => IntakeJobSourceGql, { nullable: true })
  @IsOptional()
  @IsEnum(IntakeJobSourceGql)
  source?: IntakeJobSourceGql;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(7)
  integrationId?: string;

  /** Owner of the connection (merchant filter). */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  userId?: string;

  /** Matches an event id or an order id exactly — the two handles an operator
   *  pastes in from a store's admin or our own. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}

@ArgsType()
export class IntakeJobIdsArgs {
  @Field(() => [ID])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @IsString({ each: true })
  ids!: string[];
}
