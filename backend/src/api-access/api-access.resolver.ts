import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { IsIP } from 'class-validator';
import { ArgsType, Field } from '@nestjs/graphql';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import { ApiAccessService } from './api-access.service';
import {
  ApiAccessEnabledArgs,
  ApiAccessIdArgs,
  ApiAccessKeyPageModel,
  ApiAccessLimitArgs,
  ApiAccessListArgs,
  ApiAccessLogPageModel,
  ApiAccessLogsArgs,
  ApiAccessMerchantArgs,
  ApiAccessSecretModel,
} from './api-access.models';

/** Website Integration → API Access. Top-tier only (it mints credentials). */
const ACCESS = 'api-access.manage';

@ArgsType()
class ApiAccessIpArgs {
  @Field() @IsIP() ip!: string;
}

@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
@Permissions(ACCESS)
export class ApiAccessResolver {
  constructor(private readonly svc: ApiAccessService) {}

  @Query(() => ApiAccessKeyPageModel)
  apiAccessKeys(@Args() a: ApiAccessListArgs): Promise<ApiAccessKeyPageModel> {
    return this.svc.list({
      page: a.page,
      perPage: a.perPage,
      search: a.search,
      sort: a.sort,
      dir: a.dir === 'asc' ? 'asc' : 'desc',
      enabled: a.enabled,
      marketplace: a.marketplace,
    }) as Promise<ApiAccessKeyPageModel>;
  }

  @Query(() => ApiAccessLogPageModel)
  apiAccessLogs(@Args() a: ApiAccessLogsArgs): Promise<ApiAccessLogPageModel> {
    return this.svc.logs(BigInt(a.id), a.page, a.perPage, a.status);
  }

  @Mutation(() => ApiAccessSecretModel, {
    description: 'Create the merchant’s key. The plaintext is returned ONCE.',
  })
  apiAccessGenerate(
    @Args() a: ApiAccessMerchantArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ApiAccessSecretModel> {
    return this.svc.generate(BigInt(a.merchantId), me.id);
  }

  @Mutation(() => ApiAccessSecretModel, {
    description: 'Replace the secret. The old key stops working. Plaintext returned ONCE.',
  })
  apiAccessRegenerate(
    @Args() a: ApiAccessIdArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ApiAccessSecretModel> {
    return this.svc.regenerate(BigInt(a.id), me.id);
  }

  @Mutation(() => Boolean)
  async apiAccessSetEnabled(@Args() a: ApiAccessEnabledArgs): Promise<boolean> {
    await this.svc.setEnabled(BigInt(a.id), a.enabled);
    return true;
  }

  @Mutation(() => Boolean)
  async apiAccessSetMarketplace(@Args() a: ApiAccessEnabledArgs): Promise<boolean> {
    await this.svc.setMarketplace(BigInt(a.id), a.enabled);
    return true;
  }

  @Mutation(() => Boolean)
  async apiAccessSetBulkOrders(@Args() a: ApiAccessEnabledArgs): Promise<boolean> {
    await this.svc.setBulkOrders(BigInt(a.id), a.enabled);
    return true;
  }

  @Mutation(() => Boolean)
  async apiAccessSetLimit(@Args() a: ApiAccessLimitArgs): Promise<boolean> {
    await this.svc.setLimit(BigInt(a.id), a.limit);
    return true;
  }

  @Mutation(() => Boolean)
  async apiAccessDelete(
    @Args() a: ApiAccessIdArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.svc.remove(BigInt(a.id), me.id);
    return true;
  }

  @Mutation(() => Boolean, { description: 'Clear an auto-block and this hour’s counter.' })
  async apiAccessUnblock(@Args() a: ApiAccessIdArgs): Promise<boolean> {
    await this.svc.unblock(BigInt(a.id));
    return true;
  }

  @Mutation(() => Boolean, { description: 'Lift a temporary IP ban.' })
  async apiAccessUnblockIp(@Args() a: ApiAccessIpArgs): Promise<boolean> {
    await this.svc.unblockIp(a.ip);
    return true;
  }
}
