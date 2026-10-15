import { Field, InputType } from '@nestjs/graphql';
import { IsString, MaxLength } from 'class-validator';

@InputType()
export class SetInHouseMerchantsInput {
  /** Comma-separated user ids, e.g. "5212,5921,5485". Empty clears the list. */
  @Field()
  @IsString()
  @MaxLength(1000)
  ids!: string;
}
