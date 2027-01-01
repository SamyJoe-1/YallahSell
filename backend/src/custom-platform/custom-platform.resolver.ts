import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { AppException } from '../common/errors/app.exception';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import { CustomPlatformHooks, type Hook } from './custom-platform.hooks';
import { CustomPlatformService, type Feed, type Run } from './custom-platform.service';
import {
  CustomPlatformDeliveryModel,
  CustomPlatformHookInput,
  CustomPlatformHookModel,
  CustomPlatformHookTestModel,
  CustomPlatformEnabledArgs,
  CustomPlatformFeedInput,
  CustomPlatformFeedModel,
  CustomPlatformIdArgs,
  CustomPlatformInput,
  CustomPlatformModel,
  CustomPlatformFilterOptionsModel,
  CustomPlatformPreviewArgs,
  CustomPlatformPreviewModel,
  CustomPlatformRunModel,
  CustomPlatformRunsArgs,
  CustomPlatformTestResultModel,
  CustomPlatformHookTestArgs,
} from './custom-platform.models';

/** Website Integration → Custom Platform. Top-tier only (Developer + Super Admin). */
const ACCESS = 'custom-platform.access';

export const feedModel = (f: Feed): CustomPlatformFeedModel => ({
  id: f.id,
  platformId: f.platformId,
  kind: f.kind,
  method: f.method,
  path: f.path,
  url: f.url,
  mappingJson: JSON.stringify(f.mapping),
  filters: f.filters,
  enabled: f.enabled,
  tested: f.tested,
  testedAt: f.testedAt,
  lastRunAt: f.lastRunAt,
  lastRunOk: f.lastRunOk,
});

export const previewModel = (
  p: Awaited<ReturnType<CustomPlatformService['preview']>>,
): CustomPlatformPreviewModel => ({
  productJson: p.product ? JSON.stringify(p.product) : null,
  bodyJson: p.body ? JSON.stringify(p.body) : null,
  total: p.total,
  samplesJson: JSON.stringify(p.samples),
});

export const runModel = (r: Run): CustomPlatformRunModel => ({ ...r });

export const hookModel = (h: Hook): CustomPlatformHookModel => ({
  platformId: h.platformId,
  marketerId: h.marketerId,
  method: h.method,
  path: h.path,
  url: h.url,
  enabled: h.enabled,
  tested: h.tested,
  testedAt: h.testedAt,
  pending: h.pending,
  dead: h.dead,
  sampleJson: JSON.stringify(h.sample),
});

@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
@Permissions(ACCESS)
export class CustomPlatformResolver {
  constructor(
    private readonly svc: CustomPlatformService,
    private readonly hooks: CustomPlatformHooks,
  ) {}

  @Query(() => CustomPlatformHookModel)
  async customPlatformHook(@Args() a: CustomPlatformIdArgs): Promise<CustomPlatformHookModel> {
    return hookModel(await this.hooks.get(a.platformId));
  }

  @Mutation(() => CustomPlatformHookModel)
  async customPlatformSaveHook(@Args('input') i: CustomPlatformHookInput): Promise<CustomPlatformHookModel> {
    return hookModel(await this.hooks.save(i.platformId, { method: i.method, path: i.path }));
  }

  @Mutation(() => CustomPlatformHookTestModel)
  async customPlatformTestHook(@Args() a: CustomPlatformHookTestArgs): Promise<CustomPlatformHookTestModel> {
    const r = await this.hooks.test(a.platformId, a.body);
    return {
      hook: hookModel(r.hook),
      ok: r.result.ok,
      httpStatus: r.result.status,
      durationMs: r.result.durationMs,
      responseExcerpt: r.result.excerpt,
      error: r.result.error,
    };
  }

  @Mutation(() => CustomPlatformHookModel)
  async customPlatformSetHookEnabled(@Args() a: CustomPlatformEnabledArgs): Promise<CustomPlatformHookModel> {
    return hookModel(await this.hooks.setEnabled(a.platformId, a.enabled));
  }

  @Query(() => [CustomPlatformDeliveryModel])
  customPlatformHookDeliveries(@Args() a: CustomPlatformRunsArgs): Promise<CustomPlatformDeliveryModel[]> {
    return this.hooks.deliveries(a.platformId, a.limit ?? 50);
  }

  @Query(() => [CustomPlatformModel])
  customPlatforms(): Promise<CustomPlatformModel[]> {
    return this.svc.list();
  }

  @Query(() => CustomPlatformModel)
  customPlatform(@Args() a: CustomPlatformIdArgs): Promise<CustomPlatformModel> {
    return this.svc.get(a.platformId);
  }

  @Mutation(() => CustomPlatformModel)
  customPlatformSave(
    @Args('input') i: CustomPlatformInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<CustomPlatformModel> {
    return this.svc.save(i, BigInt(me.id));
  }

  /** Owner-only reveal of the store's webhook signing secret (what receivers verify with). */
  @Query(() => String)
  customPlatformSigningSecret(@Args() a: CustomPlatformIdArgs): Promise<string> {
    return this.svc.signingSecret(a.platformId);
  }

  @Mutation(() => Boolean)
  async customPlatformDelete(@Args() a: CustomPlatformIdArgs): Promise<boolean> {
    await this.svc.remove(a.platformId);
    return true;
  }

  @Query(() => CustomPlatformFeedModel)
  async customPlatformProductsFeed(@Args() a: CustomPlatformIdArgs): Promise<CustomPlatformFeedModel> {
    return feedModel(await this.svc.feed(a.platformId, 'products'));
  }

  @Mutation(() => CustomPlatformFeedModel)
  async customPlatformSaveProductsFeed(
    @Args('input') i: CustomPlatformFeedInput,
  ): Promise<CustomPlatformFeedModel> {
    let mapping: unknown;
    try {
      mapping = JSON.parse(i.mappingJson);
    } catch {
      throw AppException.validation('Mapping is not valid JSON.');
    }
    return feedModel(
      await this.svc.saveFeed(i.platformId, 'products', {
        method: i.method,
        path: i.path,
        mapping,
        filters: i.filters,
      }),
    );
  }

  @Mutation(() => CustomPlatformFeedModel)
  async customPlatformSetProductsEnabled(
    @Args() a: CustomPlatformEnabledArgs,
  ): Promise<CustomPlatformFeedModel> {
    return feedModel(await this.svc.setEnabled(a.platformId, 'products', a.enabled));
  }

  @Query(() => CustomPlatformPreviewModel)
  async customPlatformProductsPreview(@Args() a: CustomPlatformPreviewArgs): Promise<CustomPlatformPreviewModel> {
    return previewModel(await this.svc.preview(a.platformId, a.filters));
  }

  @Query(() => CustomPlatformFilterOptionsModel)
  customPlatformFilterOptions(): Promise<CustomPlatformFilterOptionsModel> {
    return this.svc.filterOptions();
  }

  @Mutation(() => CustomPlatformTestResultModel)
  async customPlatformTestProducts(@Args() a: CustomPlatformIdArgs): Promise<CustomPlatformTestResultModel> {
    const r = await this.svc.test(a.platformId);
    return { run: runModel(r.run), feed: feedModel(r.feed) };
  }

  /** Manual bulk push of everything that changed (50 per request), runs in the background. */
  @Mutation(() => Boolean)
  async customPlatformPushProductsNow(@Args() a: CustomPlatformIdArgs): Promise<boolean> {
    await this.svc.pushNow(a.platformId);
    return true;
  }

  @Query(() => Boolean)
  async customPlatformProductsPushing(@Args() a: CustomPlatformIdArgs): Promise<boolean> {
    return this.svc.isPushing((await this.svc.feed(a.platformId, 'products')).id);
  }

  @Query(() => [CustomPlatformRunModel])
  async customPlatformProductsRuns(@Args() a: CustomPlatformRunsArgs): Promise<CustomPlatformRunModel[]> {
    const f = await this.svc.feed(a.platformId, 'products');
    return (await this.svc.runs(f.id, a.limit ?? 50)).map(runModel);
  }
}
