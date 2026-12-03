import { MerchantScopeService } from '../scope/merchant-scope.service';
import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthzService } from '../authz/authz.service';
import type { AuthContextUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { ExportJobModel } from '../admin/admin.models';
import { ReportsService } from './reports.service';
import { ReportsExportService } from './report-export.service';
import {
  ReportExportFormat,
  ReportFilterInput,
  ReportPayloadModel,
} from './reports.models';

/**
 * Reports section — one read query, plus the PDF export job.
 *
 * TWO grants, resolved HERE, not by the guard:
 *   reports.view     staff — the platform totals; `merchantId` is a free filter.
 *   reports.viewOwn  merchant — the same pages, `merchantId` FORCED to `me.id`.
 *
 * `.view` wins when a caller somehow holds both. Everything the page draws comes
 * back in `report`; the heavy lifting (raw aggregate SQL over `orders`, currency
 * resolution, gap-filled buckets) is `ReportsService`, behind a 6h cache-first
 * read keyed — among other things — on `merchantId`, so a merchant's payload can
 * never collide with the platform-wide one.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class ReportsResolver {
  constructor(
    private readonly reports: ReportsService,
    private readonly exports: ReportsExportService,
    private readonly authz: AuthzService,
    private readonly scope: MerchantScopeService,
  ) {}

  /**
   * Narrow the incoming filter to what this caller is allowed to see.
   * - `reports.view`    → untouched (staff may filter by any merchant, or none).
   * - `reports.viewOwn` → `merchantId` overwritten with the caller's own id,
   *                       whatever the client sent.
   * - neither           → 403.
   */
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
    throw AppException.forbidden();
  }

  @Query(() => ReportPayloadModel, {
    description:
      'Revenue, orders, fulfilment and the market / product breakdowns for a window and set of filters. `reports.view` sees every merchant; `reports.viewOwn` is force-scoped to the caller.',
  })
  async report(
    @Args('filter') filter: ReportFilterInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ReportPayloadModel> {
    return this.reports.report(await this.scopeFilter(filter, me));
  }

  @Mutation(() => ExportJobModel, {
    description:
      'Generate a structured PDF of the current report (every figure, every row). xlsx is produced client-side.',
  })
  async reportsStartExport(
    @Args('filter') filter: ReportFilterInput,
    @Args('format', { type: () => ReportExportFormat }) format: ReportExportFormat,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    if (format !== ReportExportFormat.PDF) {
      throw AppException.validation(
        'Only PDF is generated server-side; xlsx is built in the browser.',
      );
    }
    return this.exports.start(me.id, await this.scopeFilter(filter, me));
  }

  @Query(() => ExportJobModel, {
    description: 'Poll a report export job started with reportsStartExport.',
  })
  reportsExportJob(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    // No extra grant check: a job id only ever comes from `reportsStartExport`
    // (which enforces the scope), and `exports.job` is owner-scoped — it throws
    // for anyone but the caller who started it.
    return this.exports.job(id, me.id);
  }
}
