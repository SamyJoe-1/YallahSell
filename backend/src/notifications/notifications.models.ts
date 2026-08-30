import {
  ArgsType,
  Field,
  ID,
  InputType,
  Int,
  ObjectType,
} from '@nestjs/graphql';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { ALL_TYPES } from './notifications.types';

/**
 * Notifications, API surface.
 *
 * No permission decorator appears on this resolver, and that is not an
 * oversight — it is the design. Every other section gates on a key
 * (`@Permissions('orders.view')`); the feed cannot, because there is no single
 * key that means "may read notifications". A merchant with no staff grants at
 * all still has a feed: their own orders reach them through the addressed arm.
 *
 * The gate is INSIDE the query instead. NotificationsService.audienceKeys
 * resolves the viewer's permissions and the feed can only return rows those
 * keys (or their own user id) match. A user with no permissions gets an empty
 * page, not a forbidden error — which is correct, because "you have nothing"
 * and "you may not ask" are different facts.
 */

/** One row in the panel. */
@ObjectType('Notification')
export class NotificationModel {
  @Field(() => ID) id!: string;

  @Field(() => String, {
    description:
      '`section.thing_happened`. The prefix is the section the panel files it under.',
  })
  type!: string;

  @Field(() => String) title!: string;
  @Field(() => String, { nullable: true }) body!: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'Deep-link parameters as a JSON string. A scalar, not a typed object: the shape differs per notification type and freezing it into the contract would make every new type a breaking change.',
  })
  data!: string | null;

  @Field(() => String) entityType!: string;
  @Field(() => String, { nullable: true }) entityId!: string | null;

  @Field(() => Int, {
    description:
      'How many records this row stands for. >1 means it collapsed a bulk operation — an import of 900 orders is ONE notification saying 900, never 900 notifications.',
  })
  itemCount!: number;

  @Field(() => String, { nullable: true }) actorLabel!: string | null;
  @Field(() => Date) createdAt!: Date;
  @Field(() => Boolean) read!: boolean;
}

@ObjectType('NotificationPage')
export class NotificationPageModel {
  @Field(() => [NotificationModel]) items!: NotificationModel[];

  @Field(() => String, {
    nullable: true,
    description:
      'Opaque cursor for the next page. Null means the end. Cursor-based and not offset-based: the feed grows at the head, so page 2 by offset re-serves rows the user already read.',
  })
  nextCursor!: string | null;
}

/**
 * What the settings gear renders.
 *
 * `available` is the whole point: it is the set of types THIS viewer can
 * actually receive, derived from their permissions. An agent is never shown a
 * "New user registered" toggle, and a merchant is never shown a products one —
 * not hidden by the client, but absent from the payload, because the client
 * must not be the thing that decides what a user may know exists.
 */
@ObjectType('NotificationSettings')
export class NotificationSettingsModel {
  @Field(() => [String]) available!: string[];
  @Field(() => [String]) muted!: string[];
}

@ArgsType()
export class NotificationFeedArgs {
  @Field(() => Int, { nullable: true, defaultValue: 20 })
  @IsOptional()
  @IsInt()
  @Min(1)
  // Hard ceiling in the ARGS as well as the service. A limit enforced only in
  // the service is one refactor away from being enforced nowhere.
  @Max(50)
  limit?: number;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsNumberString()
  cursor?: string;

  @Field(() => String, {
    nullable: true,
    description:
      'Filter to one section — the panel tabs pass `order`, `product`, …',
  })
  @IsOptional()
  @IsIn([
    'order',
    'product',
    'sku',
    'user',
    'banner',
    'collection',
    'security',
    'system',
  ])
  section?: string;
}

@InputType()
export class NotificationPrefsInput {
  @Field(() => [String], {
    description:
      'Types to MUTE. A denylist, so a notification type shipped tomorrow reaches everybody instead of nobody who ever saved settings.',
  })
  @IsArray()
  // Bounded by the vocabulary itself — a client cannot post a megabyte of
  // strings into a JSON column.
  @ArrayMaxSize(ALL_TYPES.length)
  @IsString({ each: true })
  muted!: string[];
}
