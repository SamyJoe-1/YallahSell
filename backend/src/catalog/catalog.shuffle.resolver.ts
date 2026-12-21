import { UseGuards } from '@nestjs/common';
import { Field, Int, Mutation, ObjectType, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CatalogShuffleService } from './catalog.shuffle.service';

@ObjectType()
export class CatalogShuffleStatusModel {
  @Field(() => Date, { nullable: true }) lastShuffledAt?: Date | null;
  @Field(() => String, { nullable: true }) trigger?: string | null;
  @Field(() => Date, { nullable: true }) nextAutoAt?: Date | null;
  @Field(() => Int) topCount!: number;
  @Field(() => Int) intervalDays!: number;
}

@Resolver()
export class CatalogShuffleResolver {
  constructor(private readonly shuffle: CatalogShuffleService) {}

  @Query(() => CatalogShuffleStatusModel)
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('settings.manage')
  catalogShuffleStatus(): Promise<CatalogShuffleStatusModel> {
    return this.shuffle.status();
  }

  @Mutation(() => CatalogShuffleStatusModel, {
    description:
      'Re-deal the storefront product order: random for everything, with the first slots always Top Selling.',
  })
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('settings.manage')
  shuffleCatalogOrder(
    @CurrentUser() user: AuthContextUser,
  ): Promise<CatalogShuffleStatusModel> {
    return this.shuffle.shuffleManual(user.id);
  }
}
