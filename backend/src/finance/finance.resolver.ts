import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { FinanceService } from './finance.service';
import {
  FeeOptionModel,
  ProfileFeeModel,
  ProfileOperation,
  SaveProfileFeeInput,
} from './finance.models';

/**
 * Finance → Profile Fees.
 *
 * `.view` and `.manage` are split like every other section: reading the price
 * list is what an operator does to answer a client's question, and editing it
 * changes what everybody is billed. Those are not the same trust.
 *
 * There is NO public/anonymous query here. A fee profile is what we charge, and
 * the private ones are one client's negotiated terms — that is exactly the
 * thing that must never be reachable from the storefront.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class FinanceResolver {
  constructor(private readonly finance: FinanceService) {}

  @Query(() => [ProfileFeeModel])
  @Permissions('profile-fees.view')
  profileFees(
    @Args('countryId', { type: () => Int, nullable: true }) countryId?: number,
    @Args('operation', { type: () => ProfileOperation, nullable: true })
    operation?: ProfileOperation,
    @Args('operations', { type: () => [ProfileOperation], nullable: true })
    operations?: ProfileOperation[],
    @Args('public', { nullable: true }) isPublic?: boolean,
    @Args('search', { nullable: true }) search?: string,
    @Args('includeAgency', { nullable: true }) includeAgency?: boolean,
  ): Promise<ProfileFeeModel[]> {
    return this.finance.list({
      countryId,
      operation,
      operations,
      public: isPublic,
      search,
      includeAgency,
    });
  }

  /** 128 — an agency sees ONLY its own profiles (flags + non-zero fee lines). */
  @Query(() => [ProfileFeeModel])
  @Permissions('profile-fees.viewAgency')
  agencyProfileFees(@CurrentUser() me: AuthContextUser): Promise<ProfileFeeModel[]> {
    return this.finance.listForAgency(me.id);
  }

  @Query(() => ProfileFeeModel)
  @Permissions('profile-fees.view')
  profileFee(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<ProfileFeeModel> {
    return this.finance.byId(Number(id));
  }

  /**
   * The billable-event list, FROM THE SERVER.
   *
   * The form renders one checkbox per option, and that list has to be the same
   * one the writes are validated against. Hardcoding it in the frontend means
   * adding a fee in two files and shipping a checkbox the API rejects — the
   * exact arrangement `socialPlatforms` exists to avoid on the profile page.
   */
  @Query(() => [FeeOptionModel])
  @Permissions('profile-fees.view')
  profileFeeOptions(): FeeOptionModel[] {
    return this.finance.options().map((o) => ({
      key: o.key,
      group: o.group,
      label: o.label,
      labelKey: o.labelKey,
    }));
  }

  @Mutation(() => ID)
  @Permissions('profile-fees.manage')
  saveProfileFee(
    @Args('input') input: SaveProfileFeeInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    return this.finance.save(input, me.id);
  }

  @Mutation(() => Boolean)
  @Permissions('profile-fees.manage')
  deleteProfileFee(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.finance.remove(Number(id), me.id);
  }
}
