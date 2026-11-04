import { Args, Field, InputType, Int, Mutation, ObjectType, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { IsIn, IsNumberString, IsOptional, IsString, Matches } from 'class-validator';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { AuthzService } from '../authz/authz.service';
import { StoreBillingService } from './store-billing.service';

@ObjectType('StoreBillingCharge')
export class StoreBillingChargeModel {
  @Field() id!: string;
  @Field() kind!: string;
  @Field() plan!: string;
  @Field() amount!: string;
  @Field(() => Int) orders!: number;
  @Field(() => Int) freeOrders!: number;
  @Field() note!: string;
  @Field() createdAt!: Date;
}

@ObjectType('StoreBilling')
export class StoreBillingModel {
  @Field() plan!: string;
  @Field() amount!: string;
  @Field() rate!: string;
  @Field(() => Date, { nullable: true }) nextChargeAt?: Date | null;
  @Field(() => Date, { nullable: true }) startedAt?: Date | null;
  @Field(() => Int) freePerDay!: number;
  @Field(() => Int) todayOrders!: number;
  @Field(() => Int) todayFree!: number;
  @Field() monthFees!: string;
  @Field() totalFees!: string;
  @Field(() => [StoreBillingChargeModel]) charges!: StoreBillingChargeModel[];
}

@InputType()
export class SetStorePlanInput {
  @Field() @IsNumberString() merchantId!: string;
  /** 'per_order' | 'monthly' | 'default' (back to the default plan). */
  @Field() @IsIn(['per_order', 'monthly', 'default']) plan!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @Matches(/^\d{1,6}(\.\d{1,2})?$/) amount?: string;
}

@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class StoreBillingResolver {
  constructor(
    private readonly billing: StoreBillingService,
    private readonly authz: AuthzService,
  ) {}

  /** The caller's own billing; staff (`landing-pages.viewAll`) may pass `merchantId`. */
  @Query(() => StoreBillingModel)
  @Permissions('landing-pages.view')
  async storeBilling(
    @Args('merchantId', { type: () => String, nullable: true }) merchantId: string | undefined,
    @CurrentUser() me: AuthContextUser,
  ): Promise<StoreBillingModel> {
    let owner = me.id;
    if (merchantId && /^\d{1,15}$/.test(merchantId) && (await this.authz.hasAny(me.id, ['landing-pages.viewAll']))) {
      owner = BigInt(merchantId);
    }
    return this.billing.overview(owner);
  }

  @Mutation(() => Boolean)
  @Permissions('landing-pages.review')
  async setStorePlan(
    @Args('input') input: SetStorePlanInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.billing.setPlan(
      BigInt(input.merchantId),
      input.plan === 'default' ? null : (input.plan as 'per_order' | 'monthly'),
      input.amount ?? null,
      me.id,
    );
    return true;
  }
}
