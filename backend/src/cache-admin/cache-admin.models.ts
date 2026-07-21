import { Field, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class RedisStatsModel {
  @Field(() => Boolean, { description: 'Whether Redis is reachable right now.' })
  up!: boolean;

  @Field(() => Int, { description: 'Total keys in the database (DBSIZE).' })
  totalKeys!: number;

  @Field(() => String, { description: 'Human-readable memory usage.' })
  usedMemory!: string;
}

@ObjectType({
  description:
    'One flushable cache group, rendered from the backend cache registry.',
})
export class CacheGroupModel {
  @Field(() => String) id!: string;
  @Field(() => String) label!: string;
  @Field(() => String) description!: string;

  @Field(() => String, { description: 'low | medium | high' })
  impact!: string;

  @Field(() => String, { description: 'version | pattern | noop' })
  strategy!: string;

  @Field(() => Boolean, {
    description: 'Whether this group accepts a specific item id.',
  })
  itemAddressable!: boolean;

  @Field(() => [String], {
    description: 'Group ids also flushed when this one is flushed.',
  })
  cascades!: string[];

  @Field(() => [String], { description: 'Storefront cache tags revalidated.' })
  nextTags!: string[];

  @Field(() => Int, {
    nullable: true,
    description: 'Live key count via SCAN; null when Redis is down.',
  })
  keyCount?: number | null;

  @Field(() => Boolean, {
    description: 'True when the count walk was cut short and undercounts.',
  })
  countTruncated!: boolean;
}

@ObjectType()
export class FlushPlanStepModel {
  @Field(() => String) groupId!: string;
  @Field(() => String) label!: string;
  @Field(() => String) action!: string;
  @Field(() => [String]) patterns!: string[];
  @Field(() => [String]) keys!: string[];
}

@ObjectType({
  description:
    'Dry run: exactly what a flush would touch, so the blast radius is visible before it fires.',
})
export class FlushPlanModel {
  @Field(() => String) target!: string;
  @Field(() => String, { nullable: true }) itemId?: string;
  @Field(() => [FlushPlanStepModel]) steps!: FlushPlanStepModel[];
  @Field(() => [String]) nextTags!: string[];
  @Field(() => Boolean) rewarm!: boolean;
  @Field(() => [String]) warnings!: string[];
}

@ObjectType()
export class FlushResultModel {
  @Field(() => String) target!: string;
  @Field(() => String, { nullable: true }) itemId?: string;
  @Field(() => Boolean) ok!: boolean;
  @Field(() => Int) keysDeleted!: number;
  @Field(() => [String]) versionsBumped!: string[];
  @Field(() => [String]) groupsFlushed!: string[];
  @Field(() => Boolean) rewarmed!: boolean;
  @Field(() => String) storefront!: string;
  @Field(() => Int) durationMs!: number;
  @Field(() => [String]) warnings!: string[];
}
