import { Field, Float, InputType, Int } from '@nestjs/graphql';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * Client page-load telemetry. Public mutation — every field is validated and
 * bounded because this input is attacker-reachable (§7): sizes are capped and
 * numbers clamped so nobody can bloat the log files with garbage.
 */
@InputType()
export class RecordPageViewInput {
  @Field()
  @IsString()
  @MaxLength(64)
  navId!: string;

  @Field()
  @IsString()
  @MaxLength(512)
  page!: string;

  @Field()
  @IsIn(['full', 'spa'])
  navType!: 'full' | 'spa';

  @Field(() => Float)
  @IsNumber()
  @Min(0)
  @Max(600_000)
  durationMs!: number;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(600_000)
  ttfbMs?: number;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(600_000)
  fcpMs?: number;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(600_000)
  lcpMs?: number;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(600_000)
  domReadyMs?: number;
}

@InputType()
export class PerfLogFilterInput {
  @Field()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'day must be YYYY-MM-DD' })
  day!: string;

  /** Hour 0-23; omit to scan the whole day. */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  hour?: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsIn(['operation', 'pageview'])
  type?: 'operation' | 'pageview';

  /** Substring match on the page route. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  route?: string;

  /** Exact navigation id — drill into a single page view. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  navId?: string;

  /** Only entries at least this slow (serverMs for operations, durationMs for pageviews). */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  minMs?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  offset?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}
