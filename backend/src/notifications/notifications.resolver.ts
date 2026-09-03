import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { resolveDateWindow } from '../admin/admin.util';
import { NotificationsService } from './notifications.service';
import {
  NotificationFeedArgs,
  NotificationPageArgs,
  NotificationPageModel,
  NotificationPrefsInput,
  NotificationSettingsModel,
  NotificationTablePageModel,
  NotificationUnreadCountsModel,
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
/**
 * Parse a client id list for the bulk mutations: distinct positive integers,
 * capped at 200, non-numeric entries dropped rather than throwing — a stray
 * value must not fail the whole action. Mirrors `numericIds` in admin.util.
 */
function toEventIds(ids: readonly string[]): bigint[] {
  const out = new Set<bigint>();
  for (const raw of ids.slice(0, 200)) {
    if (/^\d+$/.test(raw)) out.add(BigInt(raw));
  }
  return [...out];
}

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
      sections: args.sections ?? null,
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

  @Query(() => NotificationTablePageModel, {
    name: 'notificationsPage',
    description:
      'The full-page feed (`/notifications`). The same list contract as every admin table — page / search / date window / sort — scoped to you exactly like the bell. Not permission-gated for the same reason the feed is not.',
  })
  async page(
    @Args() args: NotificationPageArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<NotificationTablePageModel> {
    const w = resolveDateWindow(args.datePreset, args.dateFrom, args.dateTo);
    const res = await this.notifications.page(me.id, {
      page: args.page,
      perPage: args.perPage,
      sort: args.sort ?? null,
      dir: String(args.dir) === 'asc' ? 'asc' : 'desc',
      section: args.section ?? null,
      search: args.search ?? null,
      read: args.read,
      gte: w.gte ?? null,
      lt: w.lt ?? null,
    });

    const perPage = args.perPage;
    const totalPages = Math.max(1, Math.ceil(res.total / perPage));
    const clamped = args.page > totalPages;
    const page = clamped ? 1 : args.page;

    return {
      rows: res.rows.map((n) => ({
        ...n,
        data: n.data ? JSON.stringify(n.data) : null,
      })),
      pageInfo: {
        page,
        perPage,
        total: res.total,
        totalPages,
        from: res.total === 0 ? 0 : (page - 1) * perPage + 1,
        to: Math.min(page * perPage, res.total),
        clamped,
      },
      scanCapped: res.scanCapped,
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

  @Query(() => NotificationUnreadCountsModel, {
    description:
      'Unread totals per offcanvas tab (all / order / product / system), each capped at 100. Whole-viewer counts — independent of how many feed rows are loaded.',
  })
  async notificationUnreadCounts(
    @CurrentUser() me: AuthContextUser,
  ): Promise<NotificationUnreadCountsModel> {
    return this.notifications.unreadCounts(me.id);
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
      'Bulk mark-read — the full-page table’s row-selection action. At most 200 ids; non-numeric ids are ignored.',
  })
  async markNotificationsRead(
    @Args('ids', { type: () => [ID] }) ids: string[],
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.notifications.markManyRead(me.id, toEventIds(ids));
    return true;
  }

  @Mutation(() => Boolean, {
    description:
      'Bulk clear — the full-page table’s row-selection action. Never deletes the events; at most 200 ids.',
  })
  async dismissNotifications(
    @Args('ids', { type: () => [ID] }) ids: string[],
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.notifications.dismissMany(me.id, toEventIds(ids));
    return true;
  }

  @Mutation(() => Boolean, {
    description:
      'Clear the ENTIRE feed for the caller. Writes ONE watermark row; events created afterwards are unaffected. Never deletes an event — other people still see it.',
  })
  async dismissAllNotifications(
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.notifications.dismissAll(me.id);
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
