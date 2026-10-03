import { Inject, UseGuards } from '@nestjs/common';
import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { AppException } from '../common/errors/app.exception';
import { AuthzService } from '../authz/authz.service';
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
  QsAttemptPageModel,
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
/** Edit the Connection tab (credentials, scope, master switch, test). */
const CONNECTION = 'qs-integration.connection';
/** Edit the Cron tab (schedule, attempts, status words, run now). */
const CRON = 'qs-integration.cron';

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
    private readonly authz: AuthzService,
  ) {}

  private async need(me: AuthContextUser, key: string): Promise<void> {
    if (!(await this.authz.hasAll(me.id, [key]))) {
      throw AppException.forbidden(
        'You do not have permission to change this.',
      );
    }
  }

  private async model(
    s: QsSettings,
    me: AuthContextUser,
  ): Promise<QsSettingsModel> {
    const [canEditConnection, canEditCron] = await Promise.all([
      this.authz.hasAll(me.id, [CONNECTION]),
      this.authz.hasAll(me.id, [CRON]),
    ]);
    return {
      enabled: s.enabled,
      integrated: this.mover.wired,
      canEditConnection,
      canEditCron,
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
  async qsSettings(
    @CurrentUser() me: AuthContextUser,
  ): Promise<QsSettingsModel> {
    return this.model(await this.settings.get(), me);
  }

  @Mutation(() => QsSettingsModel)
  async qsSaveSettings(
    @Args('input') i: QsSettingsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<QsSettingsModel> {
    const touchesConnection =
      i.baseUrl !== undefined ||
      i.accountNumber !== undefined ||
      i.accessToken !== undefined ||
      i.timeoutMs !== undefined ||
      i.countryCodes !== undefined ||
      i.systemActorId !== undefined;
    const touchesCron =
      i.cronEnabled !== undefined ||
      i.cronIntervalMin !== undefined ||
      i.maxPushAttempts !== undefined ||
      i.deliveredCodes !== undefined ||
      i.returnedCodes !== undefined ||
      i.cancelledCodes !== undefined;
    if (touchesConnection) await this.need(me, CONNECTION);
    if (touchesCron) await this.need(me, CRON);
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
      me,
    );
  }

  @Mutation(() => QsTestResultModel)
  async qsTestConnection(
    @CurrentUser() me: AuthContextUser,
  ): Promise<QsTestResultModel> {
    await this.need(me, CONNECTION);
    return this.settings.testConnection();
  }

  /** The master switch. A separate mutation on purpose — never a side effect of Save. */
  @Mutation(() => QsSettingsModel)
  async qsSetEnabled(
    @Args('enabled') enabled: boolean,
    @CurrentUser() me: AuthContextUser,
  ): Promise<QsSettingsModel> {
    await this.need(me, CONNECTION);
    return this.model(await this.settings.setEnabled(enabled, me.id), me);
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
  async qsSyncNow(
    @CurrentUser() me: AuthContextUser,
  ): Promise<QsSyncResultModel> {
    await this.need(me, CRON);
    return this.shipments.syncOpen();
  }

  @Mutation(() => QsCycleResultModel)
  async qsRunCycle(
    @CurrentUser() me: AuthContextUser,
  ): Promise<QsCycleResultModel> {
    await this.need(me, CRON);
    return this.cron.runCycle('manual');
  }

  /**
   * Retry WFD → DIP for these orders, as the person pressing the button. Same
   * path as the Orders page: parcel at QS first, then the real status move.
   */
  @Mutation(() => [QsPushResultModel])
  async qsRetryMove(
    @Args() a: QsIdsArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<QsPushResultModel[]> {
    const ids = a.ids.map((i) => BigInt(i));
    await this.shipments.forgiveAttempts(ids);
    const r = await this.shipments.pushOrders(ids, {
      actorId: me.id,
      moveOrders: true,
      source: ids.length > 1 ? 'bulk' : 'manual',
    });
    return r.map((x) => ({ ...x, orderId: x.orderId.toString() }));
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

  @Query(() => QsAttemptPageModel)
  qsAttempts(@Args() a: QsListArgs): Promise<QsAttemptPageModel> {
    return this.admin.attempts(a);
  }

  @Query(() => QsCallLogPageModel)
  qsCallLog(@Args() a: QsListArgs): Promise<QsCallLogPageModel> {
    return this.admin.callLog(a);
  }
}
