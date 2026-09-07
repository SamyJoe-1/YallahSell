import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { IntegrationsService } from './integrations.service';
import { IntegrationVerifyService } from './integration-verify.service';
import {
  IntegrationDetailModel,
  IntegrationFeeProfileOptionModel,
  IntegrationListArgs,
  IntegrationMarket,
  IntegrationModel,
  IntegrationPageModel,
  IntegrationSecretModel,
  IntegrationSkuModel,
  SaveIntegrationInput,
  SkuPickerArgs,
  TestResultModel,
} from './integrations.models';

/**
 * Stores → Integrations.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE PERMISSION MODEL IS THREE GRANTS, NOT TWO
 * ─────────────────────────────────────────────────────────────────────────────
 * Every other section splits `.view` / `.manage`. This one adds a third, and
 * the reason is that an integration is a MERCHANT'S OWN property, unlike a
 * country or a fee profile:
 *
 *   integrations.view    — see and edit MY OWN connections. Every merchant has
 *                          it. It is not a staff grant.
 *   integrations.manage  — create, edit, toggle, rotate. Also merchant-held:
 *                          managing his own store connection is the ordinary
 *                          use of this screen, not an administrative act.
 *   integrations.viewAll — see and act on EVERYBODY'S. Staff only.
 *
 * Without the third grant, `.view` would have to mean "the whole platform's
 * integrations" for staff and "mine" for merchants — one key with two meanings
 * decided by role, which is how a support agent ends up reading a merchant's
 * webhook configuration because someone added a role and did not think about
 * it. The scope decision lives in `IntegrationsService.scopeFor`, in one place,
 * and it keys off `viewAll` alone.
 *
 * NOTHING HERE IS PUBLIC. A connection carries a store's identity and its
 * product scope, and the webhook URL is a live credential. There is no
 * anonymous query on this resolver and there must never be one.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class IntegrationsResolver {
  constructor(
    private readonly service: IntegrationsService,
    private readonly verify: IntegrationVerifyService,
  ) {}

  @Query(() => IntegrationPageModel)
  @Permissions('integrations.view')
  integrations(
    @Args() args: IntegrationListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntegrationPageModel> {
    return this.service.list(args, me.id);
  }

  @Query(() => IntegrationDetailModel)
  @Permissions('integrations.view')
  integration(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntegrationDetailModel> {
    return this.service.detail(id, me.id);
  }

  /**
   * The wizard's Profile Fees picker.
   *
   * `integrations.manage`, NOT `profile-fees.view` — a merchant configuring his
   * own store holds the former and not the latter. The service returns only
   * PUBLIC profiles to a non-staff caller; staff also see private ones.
   */
  @Query(() => [IntegrationFeeProfileOptionModel])
  @Permissions('integrations.manage')
  integrationFeeProfiles(
    @Args('market', { type: () => IntegrationMarket }) market: IntegrationMarket,
    @Args('countryId', { type: () => Int }) countryId: number,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntegrationFeeProfileOptionModel[]> {
    return this.service.feeProfileOptions(market, countryId, me.id);
  }

  /**
   * The product picker, server-filtered.
   *
   * A query rather than a client-side filter over "all products": the legal set
   * depends on country, market AND owner, and only the server can be trusted to
   * intersect those three. Bounded by `limit` (max 200) because it feeds a
   * type-ahead, not an export.
   */
  @Query(() => [IntegrationSkuModel])
  @Permissions('integrations.view')
  integrationSkuPicker(
    @Args() args: SkuPickerArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntegrationSkuModel[]> {
    return this.service.skuPicker(args, me.id);
  }

  /**
   * Create or update. Returns the webhook URL WITH its token on create — the
   * only moment that value exists outside the merchant's clipboard.
   * `webhookUrl` is empty on update and for pull integrations.
   */
  @Mutation(() => IntegrationSecretModel)
  @Permissions('integrations.manage')
  saveIntegration(
    @Args('input') input: SaveIntegrationInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntegrationSecretModel> {
    return this.service.save(input, me.id);
  }

  @Mutation(() => IntegrationModel)
  @Permissions('integrations.manage')
  toggleIntegration(
    @Args('id', { type: () => ID }) id: string,
    @Args('status') status: boolean,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntegrationModel> {
    return this.service.toggle(id, status, me.id);
  }

  /**
   * Issue a new webhook URL and kill the old one in the same statement.
   *
   * `.manage` and not a separate grant: whoever may reconfigure the connection
   * may already point it anywhere, so rotating its URL grants nothing further.
   */
  @Mutation(() => IntegrationSecretModel)
  @Permissions('integrations.manage')
  rotateIntegrationSecret(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<IntegrationSecretModel> {
    return this.service.rotateSecret(id, me.id);
  }

  /**
   * Test Connection.
   *
   * A MUTATION, not a query, and deliberately so: on success it claims the shop
   * domain, stamps `verifiedAt` and can bring the connection live. Calling that
   * a query would put a state change behind a verb the client is entitled to
   * retry, prefetch, or cache.
   */
  @Mutation(() => TestResultModel)
  @Permissions('integrations.manage')
  testIntegration(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<TestResultModel> {
    return this.verify.test(id, me.id);
  }
}
