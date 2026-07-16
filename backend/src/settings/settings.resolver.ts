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
import { AppSettingModel, ClientConfig } from './settings.models';
import { SettingsService } from './settings.service';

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
  constructor(private readonly settings: SettingsService) {}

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
}
