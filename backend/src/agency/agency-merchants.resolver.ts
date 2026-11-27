import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import type { AuthContextUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { AdminAgentPageModel, AdminAgentRowModel } from '../admin/admin.agents.dto';
import { AgencyMerchantsService } from './agency-merchants.service';
import {
  AgencyMerchantsArgs,
  CreateAgencyMerchantInput,
  UpdateAgencyMerchantInput,
} from './agency-merchants.dto';

/**
 * Agency `/merchants` (127). Permission keys gate the verbs; the SCOPE (this
 * agency's own members) is applied in the service from `me.id`, never from the
 * client. There is deliberately no set-password mutation (R1).
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class AgencyMerchantsResolver {
  constructor(private readonly merchants: AgencyMerchantsService) {}

  @Query(() => AdminAgentPageModel)
  @Permissions('agency.merchants.view')
  agencyMerchants(
    @Args() args: AgencyMerchantsArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AdminAgentPageModel> {
    return this.merchants.list(args, me.id);
  }

  @Query(() => AdminAgentRowModel)
  @Permissions('agency.merchants.view')
  agencyMerchant(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AdminAgentRowModel> {
    if (!/^[1-9]\d{0,17}$/.test(id)) throw AppException.notFound('That account does not exist.');
    return this.merchants.one(BigInt(id), me.id);
  }

  @Mutation(() => ID)
  @Permissions('agency.merchants.create')
  agencyCreateMerchant(
    @Args('input') input: CreateAgencyMerchantInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.merchants.create(input, me.id);
  }

  @Mutation(() => ID)
  @Permissions('agency.merchants.edit')
  agencyUpdateMerchant(
    @Args('input') input: UpdateAgencyMerchantInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.merchants.update(input, me.id);
  }

  @Mutation(() => Boolean)
  @Permissions('agency.merchants.setStatus')
  agencySetMerchantActive(
    @Args('id', { type: () => ID }) id: string,
    @Args('active', { type: () => Boolean }) active: boolean,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.merchants.setActive(id, active, me.id);
  }
}
