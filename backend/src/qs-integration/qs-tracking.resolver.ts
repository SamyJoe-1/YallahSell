import { MerchantScopeService } from '../scope/merchant-scope.service';
import { UseGuards } from '@nestjs/common';
import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { AppException } from '../common/errors/app.exception';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { AuthzService } from '../authz/authz.service';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import { ShipmentTrackingModel } from './qs-integration.models';
import { QsTrackingService } from './qs-tracking.service';

/**
 * Shipment Tracking — the page every order viewer can open, NOT the staff-only
 * QS Integration console. Gate: `orders.view`; scope: `orders.viewAll` sees any
 * AWB, everyone else only AWBs of their own orders (enforced in the service,
 * where a foreign AWB is indistinguishable from an unknown one).
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
@Permissions('orders.view')
export class ShipmentTrackingResolver {
  constructor(
    private readonly tracking: QsTrackingService,
    private readonly authz: AuthzService,
    private readonly scope: MerchantScopeService,
  ) {}

  private async viewer(me: AuthContextUser) {
    const sc = await this.scope
      .resolve(me.id, { all: 'orders.viewAll', agency: 'orders.viewAgency', self: 'orders.view' })
      .catch(() => ({ kind: 'self', id: me.id }) as const);
    return {
      userId: me.id,
      viewAll: sc.kind === 'all',
      agencyIds: sc.kind === 'agency' ? sc.ids : null,
    };
  }

  @Query(() => ShipmentTrackingModel, {
    description:
      'The stored status flow of an AWB. Served from our database; QS is called only when nothing is stored yet.',
  })
  async shipmentTracking(
    @CurrentUser() me: AuthContextUser,
    @Args('awb', { type: () => String, nullable: true }) awb?: string,
    @Args('orderId', { type: () => ID, nullable: true }) orderId?: string,
  ): Promise<ShipmentTrackingModel> {
    const v = await this.viewer(me);
    if (awb?.trim()) return this.tracking.view(awb, v);
    if (orderId && /^\d+$/.test(orderId)) {
      return this.tracking.view(
        await this.tracking.awbForOrder(BigInt(orderId), v),
        v,
      );
    }
    throw AppException.validation('An AWB or an order id is required.');
  }

  @Mutation(() => String, {
    description:
      'Correct the AWB of an order in DIP. Staff only (orders.awbEdit). Returns the saved AWB.',
  })
  @Permissions('orders.view', 'orders.awbEdit')
  async setOrderAwb(
    @Args('orderId', { type: () => ID }) orderId: string,
    @Args('awb') awb: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    if (!/^\d+$/.test(orderId)) throw AppException.validation('Bad order id');
    return this.tracking.setAwb(BigInt(orderId), awb, me.id);
  }

  @Mutation(() => ShipmentTrackingModel, {
    description: 'Pull the latest flow from QS. One call per AWB per minute.',
  })
  async refreshShipmentTracking(
    @Args('awb') awb: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ShipmentTrackingModel> {
    return this.tracking.refresh(awb, await this.viewer(me));
  }
}
