import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CacheAdminService } from './cache-admin.service';
import { FlushCacheInput } from './dto/cache-admin.inputs';
import {
  CacheGroupModel,
  FlushPlanModel,
  FlushResultModel,
  RedisStatsModel,
} from './cache-admin.models';

/**
 * Cache administration API.
 *
 * Every field is behind `cache.flush` — a permission of its own rather than
 * reusing `settings.manage`. Flushing the catalog namespace on a busy
 * marketplace is a capacity event (every list read misses until the caches
 * refill), so it should be grantable to whoever runs data fixes without also
 * handing them debug-mode and telemetry switches, and revocable without
 * revoking those.
 *
 * Cache policy for this resolver: NOT cached. These reads report live Redis
 * state — caching a cache inspector would be self-defeating, and it is an
 * on-demand admin surface, not a hot path.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
@Permissions('cache.flush')
export class CacheAdminResolver {
  constructor(private readonly admin: CacheAdminService) {}

  @Query(() => RedisStatsModel, {
    description: 'Live Redis connection, key count and memory usage.',
  })
  async redisStats(): Promise<RedisStatsModel> {
    const s = await this.admin.redisStats();
    return s ?? { up: false, totalKeys: 0, usedMemory: '—' };
  }

  @Query(() => [CacheGroupModel], {
    description:
      'Every flushable cache group with its live key count. Rendered from the backend registry, so it can never drift from what is actually cached.',
  })
  async cacheGroups(): Promise<CacheGroupModel[]> {
    return this.admin.inventory();
  }

  @Query(() => FlushPlanModel, {
    description:
      'Dry run — resolves the full blast radius (cascades, patterns, storefront tags) without flushing anything.',
  })
  async cacheFlushPlan(
    @Args('input') input: FlushCacheInput,
  ): Promise<FlushPlanModel> {
    return this.admin.plan(input.target, input.itemId);
  }

  @Mutation(() => FlushResultModel, {
    description:
      'Flush a cache group (optionally one item), re-warm the backend caches, then revalidate the storefront — in that order.',
  })
  async flushCache(
    @Args('input') input: FlushCacheInput,
    @CurrentUser() user: AuthContextUser,
  ): Promise<FlushResultModel> {
    return this.admin.flush(input.target, input.itemId, user.id);
  }
}
