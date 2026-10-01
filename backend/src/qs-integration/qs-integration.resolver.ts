import { Inject, UseGuards } from '@nestjs/common';
import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import { QS_ORDER_MOVER } from './qs-order-mover';
import type { QsOrderMover } from './qs-order-mover';
import { QsAdminService } from './qs-admin.service';
import { QsCronService } from './qs-cron.service';
import { QsSettingsService } from './qs-settings.service';
import type { QsSettings } from './qs-settings.service';
import { QsShipmentService } from './qs-shipment.service';
import {
  QsAwbsArgs,
  QsCallLogPageModel,
  QsCycleResultModel,
  QsIdsArgs,
  QsListArgs,
  QsOrderIdsArgs,
  QsPushResultModel,
  QsQuantityModel,
  QsSandboxOrderInput,
  QsSandboxResultModel,
  QsSettingsInput,
  QsSettingsModel,
  QsShipmentPageModel,
  QsSkusArgs,
  QsSyncResultModel,
  QsTestResultModel,
  QsTrackRowModel,
  QsUpdateNameArgs,
} from './qs-integration.models';

const ACCESS = 'qs-integration.access';

/**
 * Website Integration → QS Integration — the whole GraphQL surface.
 *
 * ONE permission, `qs-integration.access`, on the whole resolver: enter the
 * page and do anything inside it. Staff-only by seed (it is in no seller set).
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
@Permissions(ACCESS)
export class QsIntegrationResolver {
  constructor(
    private readonly settings: QsSettingsService,
    private readonly shipments: QsShipmentService,
    private readonly admin: QsAdminService,
    private readonly cron: QsCronService,
    @Inject(QS_ORDER_MOVER) private readonly mover: QsOrderMover,
  ) {}

  private model(s: QsSettings): QsSettingsModel {
    return {
      enabled: s.enabled,
      integrated: this.mover.wired,
      baseUrl: s.baseUrl,
      accountNumber: s.accountNumber,
      hasAccessToken: s.hasAccessToken,
      timeoutMs: s.timeoutMs,
      cronEnabled: s.cronEnabled,
      cronIntervalMin: s.cronIntervalMin,
      maxPushAttempts: s.maxPushAttempts,
      countryCodes: s.countryCodes,
      systemActorId:
        s.systemActorId === null ? null : s.systemActorId.toString(),
      deliveredCodes: s.statusMap?.delivered ?? [],
      returnedCodes: s.statusMap?.returned ?? [],
      cancelledCodes: s.statusMap?.cancelled ?? [],
      lastTestAt: s.lastTestAt,
      lastTestOk: s.lastTestOk,
      lastTestMessage: s.lastTestMessage,
      lastCronAt: s.lastCronAt,
      lastCronSummary: s.lastCronSummary,
    };
  }

  // ── settings ──────────────────────────────────────────────────────────────

  @Query(() => QsSettingsModel)
  async qsSettings(): Promise<QsSettingsModel> {
    return this.model(await this.settings.get());
  }

  @Mutation(() => QsSettingsModel)
  async qsSaveSettings(
    @Args('input') i: QsSettingsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<QsSettingsModel> {
    const touchesMap =
      i.deliveredCodes !== undefined ||
      i.returnedCodes !== undefined ||
      i.cancelledCodes !== undefined;
    const cur = touchesMap ? (await this.settings.get()).statusMap : null;
    const clean = (
      a: string[] | undefined,
      fallback: string[] | undefined,
    ): string[] => (a ?? fallback ?? []).map((x) => x.trim()).filter(Boolean);
    return this.model(
      await this.settings.update(
        {
          baseUrl: i.baseUrl,
          accountNumber: i.accountNumber,
          accessToken: i.accessToken,
          timeoutMs: i.timeoutMs,
          cronEnabled: i.cronEnabled,
          cronIntervalMin: i.cronIntervalMin,
          maxPushAttempts: i.maxPushAttempts,
          countryCodes: i.countryCodes,
          systemActorId:
            i.systemActorId === undefined ? undefined : BigInt(i.systemActorId),
          statusMap: touchesMap
            ? {
                delivered: clean(i.deliveredCodes, cur?.delivered),
                returned: clean(i.returnedCodes, cur?.returned),
                cancelled: clean(i.cancelledCodes, cur?.cancelled),
              }
            : undefined,
        },
        me.id,
      ),
    );
  }

  @Mutation(() => QsTestResultModel)
  qsTestConnection(): Promise<QsTestResultModel> {
    return this.settings.testConnection();
  }

  /** The master switch. A separate mutation on purpose — never a side effect of Save. */
  @Mutation(() => QsSettingsModel)
  async qsSetEnabled(
    @Args('enabled') enabled: boolean,
    @CurrentUser() me: AuthContextUser,
  ): Promise<QsSettingsModel> {
    return this.model(await this.settings.setEnabled(enabled, me.id));
  }

  // ── test bench (all work while disabled) ──────────────────────────────────

  @Query(() => [QsQuantityModel])
  qsProductQuantities(
    @Args() { skus }: QsSkusArgs,
  ): Promise<QsQuantityModel[]> {
    return this.admin.quantities(skus);
  }

  @Query(() => [QsTrackRowModel])
  qsTrack(@Args() { awbs }: QsAwbsArgs): Promise<QsTrackRowModel[]> {
    return this.admin.track(awbs);
  }

  @Mutation(() => QsSandboxResultModel)
  qsSandboxOrder(
    @Args('input') input: QsSandboxOrderInput,
  ): Promise<QsSandboxResultModel> {
    return this.admin.sandboxOrder(input);
  }

  @Mutation(() => QsQuantityModel)
  async qsRenameProduct(@Args() a: QsUpdateNameArgs): Promise<QsQuantityModel> {
    const r = await this.admin.renameProduct(a.sku, a.name);
    return {
      sku: r.sku,
      found: true,
      name: r.name,
      available: null,
      message: null,
    };
  }

  // ── real orders ───────────────────────────────────────────────────────────

  /** Push WFD orders. `moveOrders` requires the module enabled; a plain test push does not. */
  @Mutation(() => [QsPushResultModel])
  async qsPushOrders(
    @Args() a: QsOrderIdsArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<QsPushResultModel[]> {
    const r = await this.shipments.pushOrders(
      a.orderIds.map((i) => BigInt(i)),
      { actorId: me.id, moveOrders: a.moveOrders },
    );
    return r.map((x) => ({ ...x, orderId: x.orderId.toString() }));
  }

  @Mutation(() => QsSyncResultModel)
  qsSyncNow(): Promise<QsSyncResultModel> {
    return this.shipments.syncOpen();
  }

  @Mutation(() => QsCycleResultModel)
  qsRunCycle(): Promise<QsCycleResultModel> {
    return this.cron.runCycle('manual');
  }

  @Mutation(() => Int)
  qsRetryShipments(@Args() { ids }: QsIdsArgs): Promise<number> {
    return this.shipments.retry(ids.map((i) => BigInt(i)));
  }

  // ── monitoring ────────────────────────────────────────────────────────────

  @Query(() => QsShipmentPageModel)
  qsShipments(@Args() a: QsListArgs): Promise<QsShipmentPageModel> {
    return this.admin.shipments(a);
  }

  @Query(() => QsCallLogPageModel)
  qsCallLog(@Args() a: QsListArgs): Promise<QsCallLogPageModel> {
    return this.admin.callLog(a);
  }
}
