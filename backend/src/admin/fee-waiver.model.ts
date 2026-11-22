import { Field, Int, ObjectType } from '@nestjs/graphql';

/** 122 — one account's free-of-fees grant. */
@ObjectType()
export class FeeWaiverModel {
  @Field() enabled!: boolean;
  @Field(() => Int) freeLeft!: number;
  @Field(() => Int) granted!: number;
}
