import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class LogSectionModel {
  @Field() id!: string;
  @Field() label!: string;
  @Field() description!: string;
  /** Bytes currently on disk for this section (0 when it has no files yet). */
  @Field(() => Float) bytes!: number;
  @Field(() => Int) files!: number;
}

@ObjectType()
export class AppLogEntryModel {
  @Field() t!: string;
  @Field() level!: string;
  @Field() section!: string;
  @Field() code!: string;
  @Field() message!: string;
  @Field() origin!: string;
  @Field({ nullable: true }) traceId?: string;
  @Field({ nullable: true }) op?: string;
  @Field({ nullable: true }) route?: string;
  @Field({ nullable: true }) userId?: string;
  @Field(() => Float, { nullable: true }) ms?: number;
  /** Redacted structured detail, serialized — the admin UI pretty-prints it. */
  @Field({ nullable: true }) contextJson?: string;
  @Field(() => [String], { nullable: true }) stack?: string[];
}

@ObjectType()
export class AppLogPage {
  @Field(() => [AppLogEntryModel]) entries!: AppLogEntryModel[];
  @Field(() => Int) total!: number;
}

@ObjectType()
export class LogStatRow {
  @Field() key!: string;
  @Field(() => Int) ok!: number;
  @Field(() => Int) err!: number;
  /** Failure percentage 0–100, one decimal. */
  @Field(() => Float) errorRate!: number;
}

@ObjectType()
export class LogSectionCount {
  @Field() section!: string;
  /** Lines actually written to that section's files for the day. */
  @Field(() => Int) errors!: number;
  @Field(() => Int) warnings!: number;
  @Field(() => Int) infos!: number;
}

@ObjectType()
export class LogStatsModel {
  /**
   * False when the counter store (Redis) is unavailable. The UI MUST say so
   * rather than render zeros — "no data" and "no errors" look identical on a
   * card and mean opposite things.
   */
  @Field() available!: boolean;
  @Field() day!: string;
  @Field(() => LogStatRow) total!: LogStatRow;
  @Field(() => [LogStatRow]) sections!: LogStatRow[];
  @Field(() => [LogStatRow]) operations!: LogStatRow[];
  @Field(() => [LogStatRow]) routes!: LogStatRow[];
  /** Error/warn/info counts on disk for the day, from the log files. */
  @Field(() => Int) errors!: number;
  @Field(() => Int) warnings!: number;
  @Field(() => Int) infos!: number;
  /**
   * The same disk counts split per section. Drives the section chips' badges —
   * which must reflect "lines you can actually open here", NOT the failure-rate
   * counter (that counts control-flow rejections a section never logs).
   */
  @Field(() => [LogSectionCount]) sectionCounts!: LogSectionCount[];
}
