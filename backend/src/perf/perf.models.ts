import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class PerfQueryModel {
  /** SQL with `?` placeholders — parameter values are never stored. */
  @Field() sql!: string;
  @Field(() => Float) ms!: number;
}

/**
 * One perf log record. A union of the two entry shapes ("operation" and
 * "pageview") flattened into nullable fields — simpler for the admin table
 * than a GraphQL union, and the log format can evolve without schema breaks.
 */
@ObjectType()
export class PerfLogEntryModel {
  @Field() t!: string; // ISO timestamp
  @Field() type!: string; // 'operation' | 'pageview'
  @Field({ nullable: true }) navId?: string;
  @Field({ nullable: true }) page?: string;
  @Field({ nullable: true }) userId?: string;

  // -- operation fields
  @Field({ nullable: true }) op?: string;
  @Field(() => Float, { nullable: true }) serverMs?: number;
  @Field(() => Float, { nullable: true }) queryMs?: number;
  @Field(() => [PerfQueryModel], { nullable: true }) queries?: PerfQueryModel[];
  @Field({ nullable: true }) errorCode?: string;
  @Field({ nullable: true }) traceId?: string;

  // -- pageview fields
  @Field({ nullable: true }) navType?: string; // 'full' | 'spa'
  @Field(() => Float, { nullable: true }) durationMs?: number;
  @Field(() => Float, { nullable: true }) ttfbMs?: number;
  @Field(() => Float, { nullable: true }) fcpMs?: number;
  @Field(() => Float, { nullable: true }) lcpMs?: number;
  @Field(() => Float, { nullable: true }) domReadyMs?: number;
}

@ObjectType()
export class PerfLogPage {
  @Field(() => [PerfLogEntryModel]) entries!: PerfLogEntryModel[];
  @Field(() => Int) total!: number;
}
