import { Field, InputType, Int } from '@nestjs/graphql';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { LOG_LEVELS } from '../app-log';
import { LOG_SECTION_IDS } from '../log-sections';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

@InputType()
export class AppLogFilterInput {
  @Field()
  @Matches(DAY, { message: 'day must be YYYY-MM-DD' })
  day!: string;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  hour?: number;

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsIn(LOG_SECTION_IDS as string[], { each: true })
  sections?: string[];

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsIn(LOG_LEVELS as string[], { each: true })
  levels?: string[];

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  traceId?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  code?: string;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  offset?: number;

  // Bounded so an admin (or a stolen admin token) cannot ask the process to
  // materialise an entire day of logs in memory in one response.
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}

@InputType()
export class ClearAppLogsInput {
  /** Omit to clear every section. */
  @Field({ nullable: true })
  @IsOptional()
  @IsIn(LOG_SECTION_IDS as string[])
  section?: string;

  /** Omit to clear every day within the chosen scope. */
  @Field({ nullable: true })
  @IsOptional()
  @Matches(DAY, { message: 'day must be YYYY-MM-DD' })
  day?: string;

  /** Also reset the failure-rate counters for that day. */
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  resetStats?: boolean;
}

/**
 * Client-side fault ingest.
 *
 * PUBLIC ON PURPOSE, HARDENED ACCORDINGLY: the pages most likely to crash are
 * the ones rendered before a session exists (login, marketing, a chunk that
 * failed to load). An authenticated-only ingest would systematically miss the
 * worst failures. Everything below is therefore length-bounded, the section is
 * forced to `frontend`, the level is forced to error/warn, and the resolver
 * rate-limits per IP — a public write endpoint that can be spammed into the
 * disk is a denial-of-service vector, not a feature.
 */
@InputType()
export class RecordClientErrorInput {
  @Field()
  @IsString()
  @MaxLength(64)
  code!: string;

  @Field()
  @IsString()
  @MaxLength(500)
  message!: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  route?: string;

  /** Which UI island failed — 'notifications', 'orders-table', … */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  source?: string;

  /** traceId from the failed API call, when the crash followed one. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  traceId?: string;

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(300, { each: true })
  stack?: string[];

  @Field({ nullable: true })
  @IsOptional()
  @IsIn(['error', 'warn'])
  level?: string;
}
