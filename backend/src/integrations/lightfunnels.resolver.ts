import { Args, Field, ID, InputType, Int, Mutation, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsPositive,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { IntegrationMarket } from './integrations.models';
import { LightfunnelsService } from './lightfunnels.service';

@InputType()
export class ConnectLightfunnelsInput {
  /** The opaque grant id the OAuth callback put in the setup page URL. */
  @Field() @IsString() @Length(10, 64) grant!: string;

  @Field() @IsString() @MinLength(1) @MaxLength(160) storeName!: string;

  @Field(() => Int) @IsInt() @IsPositive() countryId!: number;

  @Field(() => IntegrationMarket) @IsEnum(IntegrationMarket) market!: IntegrationMarket;

  @Field(() => Int) @IsInt() @IsPositive() feeProfileId!: number;

  /** Products this store may sell; the order's SKU codes are matched against these. */
  @Field(() => [ID])
  @IsArray()
  @ArrayMaxSize(5000)
  @IsString({ each: true })
  skuIds!: string[];
}

/**
 * The ONLY GraphQL surface of the Lightfunnels install (136) — the setup page's single mutation.
 * Same permission as creating any other connection; the merchant is forced as the owner by
 * `IntegrationsService.save`. Deliberately not listed in the integrations wizard.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class LightfunnelsResolver {
  constructor(private readonly lightfunnels: LightfunnelsService) {}

  @Mutation(() => ID, {
    description:
      'Finish a Lightfunnels install: creates the connection and registers the order webhook with Lightfunnels. Returns the integration id.',
  })
  @Permissions('integrations.manage')
  connectLightfunnels(
    @CurrentUser() me: AuthContextUser,
    @Args('input') input: ConnectLightfunnelsInput,
  ): Promise<string> {
    return this.lightfunnels.connect(input, me.id);
  }
}
