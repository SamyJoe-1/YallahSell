import { UseGuards } from '@nestjs/common';
import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { AffiliateService } from './affiliate.service';
import {
  AffiliateProfileModel,
  AffiliateSetRatesInput,
} from './affiliate.models';

/** Staff-only (`affiliate.manage`). Nothing here is public. */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class AffiliateResolver {
  constructor(private readonly affiliate: AffiliateService) {}

  @Query(() => AffiliateProfileModel)
  @Permissions('affiliate.manage')
  affiliateProfile(
    @Args('userId', { type: () => ID }) userId: string,
  ): Promise<AffiliateProfileModel> {
    return this.affiliate.profile(BigInt(userId));
  }

  @Mutation(() => String)
  @Permissions('affiliate.manage')
  affiliateGenerateCode(
    @Args('userId', { type: () => ID }) userId: string,
    @Args('code') code: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.affiliate.generateCode(BigInt(userId), code, me.id);
  }

  @Mutation(() => Int)
  @Permissions('affiliate.manage')
  affiliateSetRates(
    @Args('input') input: AffiliateSetRatesInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    return this.affiliate.setRates(BigInt(input.userId), input.rates, me.id);
  }
}
