import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import type { AuthContextUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { AdminAgentsService } from './admin.agents.service';
import {
  AdminAgentPageModel,
  AdminAgentRowModel,
  AdminAgentsArgs,
  CreateAgentInput,
  SetAgentPasswordInput,
  UpdateAgentInput,
} from './admin.agents.dto';
import {
  AdminAgentUncalledOrderModel,
  AdminMerchantStatsModel,
} from './admin.models';

/**
 * The Agents page API. Four grants, each its own key so a role can be given
 * "see the team" without "reset their passwords":
 *
 *   agents.view       list + one row + open an agent's analytics
 *   agents.create     create an Agent account
 *   agents.edit       edit information + set password
 *   agents.setStatus  activate / deactivate
 *
 * The grant is only the FIRST layer — `AdminAgentsService` re-checks, per
 * target, that the account really is a member of the agent team.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class AdminAgentsResolver {
  constructor(private readonly agents: AdminAgentsService) {}

  @Query(() => AdminAgentPageModel)
  @Permissions('agents.view')
  adminAgents(
    @Args() args: AdminAgentsArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AdminAgentPageModel> {
    return this.agents.list(args, me.id);
  }

  /** Assigned-order figures for the agents on one page. */
  @Query(() => [AdminMerchantStatsModel])
  @Permissions('agents.view', 'agents.viewReports')
  adminAgentStats(
    @Args('ids', { type: () => [ID] }) ids: string[],
    @Args('allTime', { nullable: true }) allTime?: boolean,
  ): Promise<AdminMerchantStatsModel[]> {
    if (ids.length > 200 || !ids.every((i) => /^\d{1,18}$/.test(i))) {
      throw AppException.validation('Invalid agent ids.');
    }
    return this.agents.orderStats(ids, allTime ?? false);
  }

  /** The orders behind a "never called" count. */
  @Query(() => [AdminAgentUncalledOrderModel])
  @Permissions('agents.view', 'agents.viewReports')
  adminAgentUncalledOrders(
    @Args('id', { type: () => ID }) id: string,
    @Args('type') type: string,
  ): Promise<AdminAgentUncalledOrderModel[]> {
    const types = ['call_center', 'full_operation', 'drop_shipping'];
    if (!/^\d{1,18}$/.test(id) || !types.includes(type)) {
      throw AppException.validation('Invalid agent or order type.');
    }
    return this.agents.uncalledOrders(id, type);
  }

  @Query(() => AdminAgentRowModel)
  @Permissions('agents.view')
  adminAgent(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AdminAgentRowModel> {
    return this.agents.one(this.parseId(id), me.id);
  }

  @Mutation(() => ID)
  @Permissions('agents.create')
  adminCreateAgent(
    @Args('input') input: CreateAgentInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.agents.create(input, me.id);
  }

  @Mutation(() => ID)
  @Permissions('agents.edit')
  adminUpdateAgent(
    @Args('input') input: UpdateAgentInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.agents.update(input, me.id);
  }

  @Mutation(() => Boolean)
  @Permissions('agents.edit')
  adminSetAgentPassword(
    @Args('input') input: SetAgentPasswordInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.agents.setPassword(input.id, input.newPassword, me.id);
  }

  @Mutation(() => Boolean)
  @Permissions('agents.setStatus')
  adminSetAgentActive(
    @Args('id', { type: () => ID }) id: string,
    @Args('active', { type: () => Boolean }) active: boolean,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.agents.setActive(id, active, me.id);
  }

  /** A malformed id is "does not exist", not a 500 from `BigInt()`. */
  private parseId(raw: string): bigint {
    if (!/^[1-9]\d{0,17}$/.test(raw)) {
      throw AppException.notFound('That account does not exist.');
    }
    return BigInt(raw);
  }
}
