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
import { ShopifyAppService } from './shopify-app.service';

@InputType()
export class ConnectShopifyAppInput {
  /** The opaque grant id the OAuth callback put in the setup page URL. */
  @Field() @IsString() @Length(10, 64) grant!: string;

  @Field() @IsString() @MinLength(1) @MaxLength(160) storeName!: string;

  @Field(() => Int) @IsInt() @IsPositive() countryId!: number;

  @Field(() => IntegrationMarket) @IsEnum(IntegrationMarket) market!: IntegrationMarket;

  @Field(() => Int) @IsInt() @IsPositive() feeProfileId!: number;

  @Field(() => [ID])
  @IsArray()
  @ArrayMaxSize(5000)
  @IsString({ each: true })
  skuIds!: string[];
}

/**
 * The ONLY GraphQL surface of the official Shopify app (137): the setup page's single mutation.
 * Same permission as creating any other connection; the merchant is forced as owner by
 * `IntegrationsService.save`.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class ShopifyAppResolver {
  constructor(private readonly shopify: ShopifyAppService) {}

  @Mutation(() => ID, {
    description:
      'Finish an official Shopify app install: creates the connection and subscribes the order webhooks on the shop. Returns the integration id.',
  })
  @Permissions('integrations.manage')
  connectShopifyApp(
    @CurrentUser() me: AuthContextUser,
    @Args('input') input: ConnectShopifyAppInput,
  ): Promise<string> {
    return this.shopify.connect(input, me.id);
  }
}
