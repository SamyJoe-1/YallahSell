import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { AppSetting } from '@prisma/client';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { runtimeFlags } from '../common/runtime-flags';
import { UpdateAppSettingInput } from './dto/settings.inputs';
import { SetInHouseMerchantsInput } from './dto/in-house-merchants.input';
import {
  AppSettingModel,
  ClientConfig,
  InHouseMerchantsModel,
} from './settings.models';
import { SettingsService } from './settings.service';
import { InHouseMerchantsService } from './in-house-merchants.service';

function toModel(row: AppSetting): AppSettingModel {
  return {
    id: row.id.toString(),
    key: row.key,
    value: JSON.stringify(row.value),
    description: row.description ?? undefined,
    updatedById: row.updatedById?.toString(),
    updatedAt: row.updatedAt,
  };
}

@Resolver()
export class SettingsResolver {
  constructor(
    private readonly settings: SettingsService,
    private readonly inHouse: InHouseMerchantsService,
  ) {}

  /**
   * Public, unauthenticated, in-memory — the frontend polls this to decide
   * error verbosity and console telemetry. Booleans only; never secrets.
   */
  @Query(() => ClientConfig)
  clientConfig(): ClientConfig {
    return {
      debugMode: runtimeFlags.debugMode,
      diagnosticsMode: runtimeFlags.diagnosticsMode,
      perfLogMode: runtimeFlags.perfLogMode,
    };
  }

  @Query(() => [AppSettingModel])
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('settings.manage')
  async appSettings(): Promise<AppSettingModel[]> {
    return (await this.settings.list()).map(toModel);
  }

  @Mutation(() => AppSettingModel)
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('settings.manage')
  async updateAppSetting(
    @Args('input') input: UpdateAppSettingInput,
    @CurrentUser() user: AuthContextUser,
  ): Promise<AppSettingModel> {
    const row = await this.settings.update(input.key, input.value, user.id);
    return toModel(row);
  }

  @Query(() => InHouseMerchantsModel, {
    description:
      'The company’s own merchant accounts. Their orders live under Cold Orders.',
  })
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('settings.manage')
  async inHouseMerchants(): Promise<InHouseMerchantsModel> {
    return { ids: (await this.inHouse.ids()).map(String) };
  }

  @Mutation(() => InHouseMerchantsModel, {
    description:
      'Replace the in-house merchant list from text like "5212,5921,5485". Validated; the cache is invalidated in the same call.',
  })
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('settings.manage')
  async setInHouseMerchants(
    @Args('input') input: SetInHouseMerchantsInput,
    @CurrentUser() user: AuthContextUser,
  ): Promise<InHouseMerchantsModel> {
    const ids = await this.inHouse.set(input.ids, user.id);
    return { ids: ids.map(String) };
  }
}
