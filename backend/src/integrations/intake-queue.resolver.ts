import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { AuthzService } from '../authz/authz.service';
import { IntakeQueueService } from './intake-queue.service';
import { IntakeQueueConsumer } from './intake-queue.consumer';
import {
  IntakeJobActionResultModel,
  IntakeJobDetailModel,
  IntakeJobIdsArgs,
  IntakeJobListArgs,
  IntakeJobPageModel,
} from './intake-queue.models';

/**
 * The intake queue admin surface (047) — "the secret page".
 *
 * STAFF ONLY. Every read here can expose a customer's address and a store's raw
 * webhook body, so all of it sits behind `integrations.viewAll` — the same
 * grant that shows every merchant's connection, and one a merchant never holds.
 * `integrations.view` / `.manage` are merchant-held and deliberately absent.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class IntakeQueueResolver {
  constructor(
    private readonly queue: IntakeQueueService,
    private readonly consumer: IntakeQueueConsumer,
    private readonly authz: AuthzService,
  ) {}

  @Query(() => IntakeJobPageModel)
  @Permissions('integrations.viewAll')
  async intakeJobs(
    @Args() args: IntakeJobListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntakeJobPageModel> {
    const canViewPii = await this.authz.hasAll(me.id, ['users.viewPii']);
    return this.queue.list({
      userId: args.userId,
      canViewPii,
      page: args.page,
      perPage: args.perPage,
      status: args.status,
      source: args.source,
      integrationId: args.integrationId,
      search: args.search,
    });
  }

  @Query(() => IntakeJobDetailModel, { nullable: true })
  @Permissions('integrations.viewAll')
  async intakeJob(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<IntakeJobDetailModel | null> {
    return this.queue.getOne(BigInt(id));
  }

  /**
   * Reset the given jobs to `pending`, due now — from the retry pile or the
   * dead pile. Then nudge the consumer so a bulk re-drive starts immediately
   * rather than on the next minute tick.
   */
  @Mutation(() => IntakeJobActionResultModel)
  @Permissions('integrations.viewAll')
  async retryIntakeJobs(
    @Args() { ids }: IntakeJobIdsArgs,
  ): Promise<IntakeJobActionResultModel> {
    const affected = await this.queue.requeue(ids.map((i) => BigInt(i)));
    if (affected > 0) this.consumer.kick();
    return { affected };
  }

  @Mutation(() => IntakeJobActionResultModel)
  @Permissions('integrations.viewAll')
  async deleteIntakeJobs(
    @Args() { ids }: IntakeJobIdsArgs,
  ): Promise<IntakeJobActionResultModel> {
    const affected = await this.queue.remove(ids.map((i) => BigInt(i)));
    return { affected };
  }
}
