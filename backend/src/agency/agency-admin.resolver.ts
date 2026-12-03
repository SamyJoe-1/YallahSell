import { UseGuards } from '@nestjs/common';
import { Args, Context, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser, requestMeta } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { AuthzService } from '../authz/authz.service';
import { AppException } from '../common/errors/app.exception';
import { AuthThrottleService } from '../auth/auth-throttle.service';
import { AgencyAdminService } from './agency-admin.service';
import { AgencyPublicService } from './agency-public.service';
import {
  AgencyAttachResult,
  AgencyBrandingModel,
  AgencyContactModel,
  AgencyMemberPage,
  AgencyMembersInput,
  AgencyOptionModel,
  AgencyProfileModel,
  AgencySettingsInput,
} from './agency.models';

/** Staff side — every operation is `agencies.manage`; the last two are not. */
@Resolver()
export class AgencyAdminResolver {
  constructor(
    private readonly admin: AgencyAdminService,
    private readonly publicSvc: AgencyPublicService,
    private readonly throttle: AuthThrottleService,
    private readonly authz: AuthzService,
  ) {}

  @Query(() => AgencyProfileModel)
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('agencies.manage')
  agencyProfile(@Args('userId', { type: () => ID }) userId: string): Promise<AgencyProfileModel> {
    return this.admin.profile(BigInt(userId));
  }

  @Query(() => AgencyMemberPage)
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('agencies.manage')
  agencyMembers(
    @Args('agencyId', { type: () => ID }) agencyId: string,
    @Args('search', { type: () => String, nullable: true }) search: string | null,
    @Args('page', { type: () => Int, defaultValue: 1 }) page: number,
    @Args('pageSize', { type: () => Int, defaultValue: 20 }) pageSize: number,
  ): Promise<AgencyMemberPage> {
    return this.admin.members(BigInt(agencyId), search ?? null, page, pageSize);
  }

  /** The agency picker on the staff fee/margin profile forms. */
  @Query(() => [AgencyOptionModel])
  @UseGuards(GqlAuthGuard)
  async agencyOptions(@CurrentUser() me: AuthContextUser): Promise<AgencyOptionModel[]> {
    const ok = await this.authz.hasAny(me.id, ['profile-fees.manage', 'margin-profiles.manage', 'agencies.manage', 'orders.viewAll', 'reports.view']);
    if (!ok) throw AppException.forbidden();
    return this.admin.options();
  }

  @Query(() => AgencyMemberPage)
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('agencies.manage')
  agencyAttachableMerchants(
    @Args('search', { type: () => String, nullable: true }) search: string | null,
  ): Promise<AgencyMemberPage> {
    return this.admin.attachable(search ?? null);
  }

  @Mutation(() => AgencyProfileModel)
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('agencies.manage')
  enableAgency(
    @Args('userId', { type: () => ID }) userId: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AgencyProfileModel> {
    return this.admin.enable(BigInt(userId), me.id);
  }

  @Mutation(() => AgencyProfileModel)
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('agencies.manage')
  disableAgency(
    @Args('userId', { type: () => ID }) userId: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AgencyProfileModel> {
    return this.admin.disable(BigInt(userId), me.id);
  }

  @Mutation(() => AgencyProfileModel)
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('agencies.manage')
  saveAgencySettings(
    @Args('input') input: AgencySettingsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AgencyProfileModel> {
    return this.admin.saveSettings(input, me.id);
  }

  @Mutation(() => AgencyAttachResult)
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('agencies.manage')
  attachAgencyMerchants(
    @Args('input') input: AgencyMembersInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AgencyAttachResult> {
    return this.admin.attach(BigInt(input.agencyId), input.userIds, me.id);
  }

  @Mutation(() => AgencyAttachResult)
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('agencies.manage')
  detachAgencyMerchants(
    @Args('input') input: AgencyMembersInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AgencyAttachResult> {
    return this.admin.detach(BigInt(input.agencyId), input.userIds, me.id);
  }

  // ── public / authenticated-only (no permission) ───────────────────────────

  /** Public. Returns name + logo only, rate-limited per IP (spec S8). */
  @Query(() => AgencyBrandingModel, { nullable: true })
  async agencyBranding(
    @Args('code') code: string,
    @Context() ctx: { req: any },
  ): Promise<AgencyBrandingModel | null> {
    await this.throttle.hit('agency-brand:ip', requestMeta(ctx.req).ip, 120, 600);
    return this.publicSvc.branding(code);
  }

  /** The contact of the caller's own agency, or null. */
  @Query(() => AgencyContactModel, { nullable: true })
  @UseGuards(GqlAuthGuard)
  myAgencyContact(@CurrentUser() me: AuthContextUser): Promise<AgencyContactModel | null> {
    return this.publicSvc.contactFor(me.id);
  }
}
