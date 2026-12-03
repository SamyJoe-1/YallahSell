import { MerchantScopeService } from '../scope/merchant-scope.service';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthzService } from '../authz/authz.service';
import type { AuthContextUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { ReportFilterInput } from '../reports/reports.models';
import { OperationPerformanceService } from './operation-performance.service';
import {
  OperationPerformancePayloadModel,
  OpOrdersPageInput,
  OpOrdersPageModel,
} from './operation-performance.models';

/**
 * Operation Performance — the three duration cards and the two order tables.
 *
 * SAME GRANTS AS REPORTS / INSIGHTS, resolved here exactly like
 * InsightsResolver.scopeFilter: `reports.view` filters freely,
 * `reports.viewOwn` is forced to its own merchant id, `reports.viewOwnAgent`
 * to its own agent id.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class OperationPerformanceResolver {
  constructor(
    private readonly service: OperationPerformanceService,
    private readonly authz: AuthzService,
    private readonly scope: MerchantScopeService,
  ) {}

  private async scopeFilter(
    filter: ReportFilterInput,
    me: AuthContextUser,
  ): Promise<ReportFilterInput> {
    const perms = await this.authz.getEffectivePermissions(me.id);
    if (perms.has('reports.view')) return this.scope.scopeReportFilter(me, filter);
    // 127 — an active agency is AND-scoped to its merchant set.
    if (perms.has('reports.viewAgency')) return this.scope.scopeReportFilter(me, filter);
    if (perms.has('reports.viewOwn')) {
      return { ...filter, merchantId: String(me.id) };
    }
    if (perms.has('reports.viewOwnAgent')) {
      return { ...filter, agentId: String(me.id) };
    }
    throw AppException.forbidden();
  }

  @Query(() => OperationPerformancePayloadModel, {
    description:
      'Average time per order leg (call centre, logistics, payment) plus the order-state counts, for a window and set of filters. Same filter input and grants as `insights`.',
  })
  async operationPerformance(
    @Args('filter') filter: ReportFilterInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<OperationPerformancePayloadModel> {
    return this.service.cards(await this.scopeFilter(filter, me));
  }

  @Query(() => OpOrdersPageModel, {
    description:
      'One page (max 100) of finished or still-open orders in the window, with every stage timestamp. Server-sorted on a whitelisted key.',
  })
  async operationPerformanceOrders(
    @Args('filter') filter: ReportFilterInput,
    @Args('page') page: OpOrdersPageInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<OpOrdersPageModel> {
    return this.service.ordersPage(await this.scopeFilter(filter, me), page);
  }
}
