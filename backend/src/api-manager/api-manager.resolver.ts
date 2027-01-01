import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { AuthContextUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import { ApiAccessLogPageModel, ApiAccessSecretModel } from '../api-access/api-access.models';
import {
  CustomPlatformDeliveryModel,
  CustomPlatformFeedModel,
  CustomPlatformFeedInput,
  CustomPlatformHookInput,
  CustomPlatformHookModel,
  CustomPlatformFilterOptionsModel,
  CustomPlatformPreviewArgs,
  CustomPlatformPreviewModel,
  CustomPlatformRunModel,
  CustomPlatformHookTestModel,
  CustomPlatformModel,
  CustomPlatformRunsArgs,
  CustomPlatformTestResultModel,
} from '../custom-platform/custom-platform.models';
import { AppException } from '../common/errors/app.exception';
import { feedModel, hookModel, previewModel, runModel } from '../custom-platform/custom-platform.resolver';
import {
  ApiManagerLogsArgs,
  ApiManagerOverviewModel,
  ApiManagerPlatformArgs,
  ApiManagerStoreInput,
  ApiManagerTestOrderArgs,
  ApiManagerTestOrderResultModel,
  ApiManagerHookTestArgs,
} from './api-manager.models';
import { ApiManagerService } from './api-manager.service';

/**
 * Merchant API Manager. ONE permission (`api-manager.view`, granted by an admin per
 * user/role). Everything is scoped to the caller inside the service; staff-only
 * controls are intentionally absent from this resolver.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
@Permissions('api-manager.view')
export class ApiManagerResolver {
  constructor(private readonly svc: ApiManagerService) {}

  @Query(() => ApiManagerOverviewModel)
  apiManagerOverview(@CurrentUser() me: AuthContextUser): Promise<ApiManagerOverviewModel> {
    return this.svc.overview(me.id) as Promise<ApiManagerOverviewModel>;
  }

  @Query(() => ApiAccessLogPageModel)
  apiManagerLogs(@Args() a: ApiManagerLogsArgs, @CurrentUser() me: AuthContextUser): Promise<ApiAccessLogPageModel> {
    return this.svc.logs(me.id, a.page, a.perPage, a.status) as Promise<ApiAccessLogPageModel>;
  }

  @Mutation(() => ApiAccessSecretModel, { description: 'New key; the old one stops. Plaintext returned ONCE.' })
  apiManagerRegenerateKey(@CurrentUser() me: AuthContextUser): Promise<ApiAccessSecretModel> {
    return this.svc.regenerateKey(me.id);
  }

  @Mutation(() => Boolean)
  async apiManagerDeleteKey(@CurrentUser() me: AuthContextUser): Promise<boolean> {
    await this.svc.deleteKey(me.id);
    return true;
  }

  @Mutation(() => CustomPlatformModel, { description: 'Create (first time) or edit MY one store.' })
  apiManagerSaveStore(
    @Args('input') i: ApiManagerStoreInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<CustomPlatformModel> {
    return this.svc.saveStore(me.id, i);
  }

  @Mutation(() => Boolean)
  async apiManagerDeleteStore(@Args() a: ApiManagerPlatformArgs, @CurrentUser() me: AuthContextUser): Promise<boolean> {
    await this.svc.deleteStore(me.id, a.platformId);
    return true;
  }

  @Query(() => String)
  apiManagerSigningSecret(@Args() a: ApiManagerPlatformArgs, @CurrentUser() me: AuthContextUser): Promise<string> {
    return this.svc.signingSecret(me.id, a.platformId);
  }

  @Query(() => CustomPlatformFeedModel)
  async apiManagerProductsFeed(@Args() a: ApiManagerPlatformArgs, @CurrentUser() me: AuthContextUser) {
    return feedModel(await this.svc.feed(me.id, a.platformId));
  }

  @Mutation(() => CustomPlatformTestResultModel)
  async apiManagerTestProducts(@Args() a: ApiManagerPlatformArgs, @CurrentUser() me: AuthContextUser) {
    const r = await this.svc.testProducts(me.id, a.platformId);
    return { run: runModel(r.run), feed: feedModel(r.feed) };
  }

  @Mutation(() => CustomPlatformFeedModel)
  async apiManagerSaveProductsFeed(@Args('input') i: CustomPlatformFeedInput, @CurrentUser() me: AuthContextUser) {
    let mapping: unknown;
    try {
      mapping = JSON.parse(i.mappingJson);
    } catch {
      throw AppException.validation('Mapping is not valid JSON.');
    }
    return feedModel(await this.svc.saveFeed(me.id, i.platformId, { method: i.method, path: i.path, mapping, filters: i.filters }));
  }

  @Query(() => CustomPlatformPreviewModel)
  async apiManagerProductsPreview(@Args() a: CustomPlatformPreviewArgs, @CurrentUser() me: AuthContextUser) {
    return previewModel(await this.svc.preview(me.id, a.platformId, a.filters));
  }

  @Query(() => CustomPlatformFilterOptionsModel)
  apiManagerFilterOptions(): Promise<CustomPlatformFilterOptionsModel> {
    return this.svc.filterOptions();
  }

  @Query(() => [CustomPlatformRunModel])
  async apiManagerProductsRuns(@Args() a: CustomPlatformRunsArgs, @CurrentUser() me: AuthContextUser) {
    return (await this.svc.runs(me.id, a.platformId, Math.min(a.limit ?? 50, 100))).map(runModel);
  }

  @Mutation(() => CustomPlatformHookModel)
  async apiManagerSaveHook(@Args('input') i: CustomPlatformHookInput, @CurrentUser() me: AuthContextUser) {
    return hookModel(await this.svc.saveHook(me.id, i.platformId, { method: i.method, path: i.path }));
  }

  @Query(() => CustomPlatformHookModel)
  async apiManagerHook(@Args() a: ApiManagerPlatformArgs, @CurrentUser() me: AuthContextUser) {
    return hookModel(await this.svc.hook(me.id, a.platformId));
  }

  @Mutation(() => CustomPlatformHookTestModel)
  async apiManagerTestHook(@Args() a: ApiManagerHookTestArgs, @CurrentUser() me: AuthContextUser) {
    const r = await this.svc.testHook(me.id, a.platformId, a.body);
    return {
      hook: hookModel(r.hook),
      ok: r.result.ok,
      httpStatus: r.result.status,
      durationMs: r.result.durationMs,
      responseExcerpt: r.result.excerpt,
      error: r.result.error,
    };
  }

  @Query(() => [CustomPlatformDeliveryModel])
  apiManagerHookDeliveries(@Args() a: CustomPlatformRunsArgs, @CurrentUser() me: AuthContextUser) {
    return this.svc.deliveries(me.id, a.platformId, Math.min(a.limit ?? 50, 100));
  }

  @Mutation(() => ApiManagerTestOrderResultModel)
  apiManagerSendTestOrder(
    @Args() a: ApiManagerTestOrderArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ApiManagerTestOrderResultModel> {
    return this.svc.sendTestOrder(me.id, a);
  }
}
