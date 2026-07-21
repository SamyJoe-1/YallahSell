import { Field, InputType } from '@nestjs/graphql';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

@InputType()
export class FlushCacheInput {
  @Field(() => String, {
    description:
      'Cache group id from `cacheGroups` (e.g. "catalog", "catalog.home", "user").',
  })
  // Whitelist the shape at the boundary. The registry lookup rejects unknown
  // ids anyway, but ids flow into SCAN patterns — nothing resembling a glob
  // gets past validation in the first place.
  @IsString()
  @MaxLength(64)
  @Matches(/^[a-z][a-z0-9.]*$/, {
    message: 'target must be a lowercase dotted cache group id',
  })
  target!: string;

  @Field(() => String, {
    nullable: true,
    description:
      'Optional item id (e.g. a product or user id) for item-addressable groups.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  // Ids are interpolated into exact key names. Alphanumeric + dash/underscore
  // only: no `*`, no `?`, no `:` — an id can never widen a delete.
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: 'itemId must be alphanumeric (dash and underscore allowed)',
  })
  itemId?: string;
}
