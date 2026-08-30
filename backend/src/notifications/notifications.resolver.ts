import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { NotificationsService } from './notifications.service';
import {
  NotificationFeedArgs,
  NotificationPageModel,
  NotificationPrefsInput,
  NotificationSettingsModel,
} from './notifications.models';

/**
 * The notification feed.
 *
 * Authenticated but NOT permission-gated — see the docblock in
 * notifications.models.ts for why the gate is inside the query instead. Every
 * method here is scoped to `me.id` and there is no argument anywhere on this
 * surface that names another user, so there is no shape of request that could
 * ask for somebody else's feed.
 */
@Resolver()
@UseGuards(GqlAuthGuard)
export class NotificationsResolver {
  constructor(private readonly notifications: NotificationsService) {}

  @Query(() => NotificationPageModel, {
    name: 'notifications',
    description:
      'Your notification feed, newest first. Cursor-paginated; never returns an unbounded list.',
  })
  async feed(
    @Args() args: NotificationFeedArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<NotificationPageModel> {
    const page = await this.notifications.feed(me.id, {
      limit: args.limit,
      cursor: args.cursor ?? null,
      section: args.section ?? null,
    });
    return {
      items: page.items.map((n) => ({
        ...n,
        // The JSON column crosses the wire as a string — see the field's
        // description for why it is not a typed object.
        data: n.data ? JSON.stringify(n.data) : null,
      })),
      nextCursor: page.nextCursor,
    };
  }

  @Query(() => Int, {
    description:
      'Unread count for the bell, capped at 100 (the client renders 99+ past that). Counting further is work nobody reads.',
  })
  async notificationUnreadCount(
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    return this.notifications.unreadCount(me.id);
  }

  @Query(() => NotificationSettingsModel, {
    description:
      'The gear. `available` is what THIS viewer can receive, derived from their permissions — not the whole vocabulary.',
  })
  async notificationSettings(
    @CurrentUser() me: AuthContextUser,
  ): Promise<NotificationSettingsModel> {
    const [available, prefs] = await Promise.all([
      this.notifications.eligibleTypes(me.id),
      this.notifications.prefs(me.id),
    ]);
    return { available, muted: prefs.muted };
  }

  @Mutation(() => Boolean)
  async markNotificationRead(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.notifications.markRead(me.id, BigInt(id));
    return true;
  }

  @Mutation(() => Boolean, {
    description:
      'Mark everything read. Writes ONE watermark row, not one row per notification.',
  })
  async markAllNotificationsRead(
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.notifications.markAllRead(me.id);
    return true;
  }

  @Mutation(() => Boolean, {
    description:
      'Clear one row from YOUR feed. Never deletes the event — other people can still see it.',
  })
  async dismissNotification(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.notifications.dismiss(me.id, BigInt(id));
    return true;
  }

  @Mutation(() => NotificationSettingsModel)
  async saveNotificationPrefs(
    @Args('input') input: NotificationPrefsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<NotificationSettingsModel> {
    await this.notifications.savePrefs(me.id, input.muted);
    const [available, prefs] = await Promise.all([
      this.notifications.eligibleTypes(me.id),
      this.notifications.prefs(me.id),
    ]);
    return { available, muted: prefs.muted };
  }
}
