/**
 * Finance → Margin Profiles (037).
 *
 * `.view` / `.manage` split like every other section — and it earns the split
 * more than most: the floor these profiles set decides whether an order's
 * add-on lines pay for the work of shipping them.
 */

import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { MarginProfileService } from './margin-profile.service';
import { MarginProfileModel, SaveMarginProfileInput } from './margin-profile.models';

@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class MarginProfileResolver {
  constructor(private readonly profiles: MarginProfileService) {}

  @Query(() => [MarginProfileModel])
  @Permissions('margin-profiles.view')
  marginProfiles(
    @Args('countryId', { type: () => Int, nullable: true }) countryId?: number,
    @Args('search', { nullable: true }) search?: string,
  ): Promise<MarginProfileModel[]> {
    return this.profiles.list({ countryId, search });
  }

  @Query(() => MarginProfileModel)
  @Permissions('margin-profiles.view')
  marginProfile(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<MarginProfileModel> {
    return this.profiles.byId(Number(id));
  }

  /** 128 — an agency sees ONLY its own rows, read-only. */
  @Query(() => [MarginProfileModel])
  @Permissions('margin-profiles.viewAgency')
  agencyMarginProfiles(@CurrentUser() me: AuthContextUser): Promise<MarginProfileModel[]> {
    return this.profiles.listForAgency(me.id);
  }

  @Mutation(() => ID)
  @Permissions('margin-profiles.manage')
  saveMarginProfile(
    @Args('input') input: SaveMarginProfileInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.profiles.save(input, me.id);
  }

  @Mutation(() => Boolean)
  @Permissions('margin-profiles.manage')
  deleteMarginProfile(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.profiles.remove(Number(id), me.id);
  }
}
