import { UseGuards } from '@nestjs/common';
import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { SubscriptionsService } from './subscriptions.service';
import {
  AgencySubscriptionModel,
  AgencySubscriptionPage,
  AgencySubscriptionsArgs,
  DecideSubscriptionChargeInput,
  SaveAgencySubscriptionInput,
  SubmitSubscriptionPaymentInput,
  SubscriptionChargeModel,
  SubscriptionChargePage,
} from './subscriptions.models';

const idOf = (raw: string): bigint => {
  if (!/^[1-9]\d{0,17}$/.test(raw)) throw AppException.notFound('That subscription does not exist.');
  return BigInt(raw);
};

/**
 * Agency subscriptions (131).
 *   staff   `subscriptions.manage`  - list / save / close / decide / record / history
 *   agency  `subscriptions.viewOwn` / `.pay` - its OWN active subscription only.
 * The agency scope is `me.id`, never a client argument.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class SubscriptionsResolver {
  constructor(private readonly subs: SubscriptionsService) {}

  @Query(() => AgencySubscriptionPage)
  @Permissions('subscriptions.manage')
  agencySubscriptions(@Args() args: AgencySubscriptionsArgs): Promise<AgencySubscriptionPage> {
    return this.subs.list(args);
  }

  @Query(() => SubscriptionChargePage)
  @Permissions('subscriptions.manage')
  agencySubscriptionHistory(
    @Args('subscriptionId', { type: () => ID }) subscriptionId: string,
    @Args('page', { type: () => Int, defaultValue: 1 }) page: number,
    @Args('perPage', { type: () => Int, defaultValue: 25 }) perPage: number,
  ): Promise<SubscriptionChargePage> {
    return this.subs.history(idOf(subscriptionId), page, perPage, null);
  }

  @Mutation(() => ID)
  @Permissions('subscriptions.manage')
  saveAgencySubscription(
    @Args('input') input: SaveAgencySubscriptionInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.subs.save(input, me.id);
  }

  @Mutation(() => Boolean)
  @Permissions('subscriptions.manage')
  closeAgencySubscription(
    @Args('id', { type: () => ID }) id: string,
    @Args('note', { type: () => String, nullable: true }) note: string | null,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.subs.close(idOf(id), note ?? null, me.id);
  }

  @Mutation(() => SubscriptionChargeModel)
  @Permissions('subscriptions.manage')
  decideSubscriptionCharge(
    @Args('input') input: DecideSubscriptionChargeInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<SubscriptionChargeModel> {
    return this.subs.decide(input, me.id);
  }

  @Mutation(() => Boolean)
  @Permissions('subscriptions.manage')
  recordSubscriptionPayment(
    @Args('subscriptionId', { type: () => ID }) subscriptionId: string,
    @Args('note', { type: () => String, nullable: true }) note: string | null,
    @Args('newExpiresAt', { type: () => String, nullable: true }) newExpiresAt: string | null,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.subs.recordPayment(idOf(subscriptionId), note ?? null, newExpiresAt ?? null, me.id);
  }

  // ── agency ────────────────────────────────────────────────────────────────

  @Query(() => AgencySubscriptionModel, { nullable: true })
  @Permissions('subscriptions.viewOwn')
  mySubscription(@CurrentUser() me: AuthContextUser): Promise<AgencySubscriptionModel | null> {
    return this.subs.mine(me.id);
  }

  @Query(() => SubscriptionChargePage)
  @Permissions('subscriptions.viewOwn')
  async mySubscriptionHistory(
    @Args('page', { type: () => Int, defaultValue: 1 }) page: number,
    @Args('perPage', { type: () => Int, defaultValue: 25 }) perPage: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<SubscriptionChargePage> {
    const cur = await this.subs.mine(me.id);
    if (!cur) return { rows: [], total: 0 };
    return this.subs.history(BigInt(cur.id), page, perPage, me.id);
  }

  @Mutation(() => SubscriptionChargeModel)
  @Permissions('subscriptions.pay')
  submitSubscriptionPayment(
    @Args('input') input: SubmitSubscriptionPaymentInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<SubscriptionChargeModel> {
    return this.subs.submit(me.id, input);
  }
}
