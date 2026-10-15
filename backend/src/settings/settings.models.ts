import { Field, ID, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class AppSettingModel {
  @Field(() => ID) id!: string;
  @Field() key!: string;
  /** JSON-encoded value (booleans today; objects/numbers can ship later without a schema break). */
  @Field() value!: string;
  @Field({ nullable: true }) description?: string;
  @Field({ nullable: true }) updatedById?: string;
  @Field() updatedAt!: Date;
}

/** The company's own merchant accounts ("YallahSell Merchants"). */
@ObjectType()
export class InHouseMerchantsModel {
  @Field(() => [ID]) ids!: string[];
}

/**
 * Public runtime config — safe for any visitor (booleans only, no secrets).
 * The frontend reads this before login to decide error verbosity and whether
 * the diagnostics console is active.
 */
@ObjectType()
export class ClientConfig {
  @Field() debugMode!: boolean;
  @Field() diagnosticsMode!: boolean;
  @Field() perfLogMode!: boolean;
}
