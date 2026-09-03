import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { SignalsService } from './signals.service';
import { SectionBadgeModel, SignalSectionEnum } from './signals.models';
import type { SignalSection } from './signals.types';

/**
 * The section counters.
 *
 * Authenticated but NOT decorator-gated, for the same reason the notification
 * feed is not: the gate is PER SECTION and lives inside the service, which
 * filters the result to the sections this viewer holds the audience grant for.
 * A `@Permissions('users.view')` here would hide the Orders counter from
 * somebody who may see orders but not users.
 *
 * Every method is scoped to `me.id`, and no argument on this surface names
 * another user — there is no shape of request that reads or writes somebody
 * else's counters.
 */
@Resolver()
@UseGuards(GqlAuthGuard)
export class SignalsResolver {
  constructor(private readonly signals: SignalsService) {}

  @Query(() => [SectionBadgeModel], {
    description:
      'Per-section "new arrivals" counters for the signed-in viewer. Only sections they may see are returned.',
  })
  sectionBadges(
    @CurrentUser() me: AuthContextUser,
  ): Promise<SectionBadgeModel[]> {
    return this.signals.badges(me.id);
  }

  @Mutation(() => Boolean, {
    description:
      'Acknowledge one section ("I saw it"). Writes ONE watermark row, not one per item. Returns false when the viewer may not see that counter.',
  })
  dismissSectionBadge(
    @Args('section', { type: () => SignalSectionEnum })
    section: SignalSection,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.signals.dismiss(me.id, section);
  }
}
