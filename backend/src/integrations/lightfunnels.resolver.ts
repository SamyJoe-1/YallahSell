import { Args, Field, ID, InputType, Int, Mutation, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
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

  /** Staff/agency only: the merchant to connect. `save` checks the caller may act for them. */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  userId?: string;
}

/**
 * The ONLY GraphQL surface of the Lightfunnels install (136) — the setup page's single mutation.
 * Same permission as creating any other connection; ownership is decided by
 * `IntegrationsService.save` (a merchant is always the owner; staff/agency may name one).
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
