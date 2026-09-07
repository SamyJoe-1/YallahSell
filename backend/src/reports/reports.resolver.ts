import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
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
 * Reports section — one read query, plus the PDF export job, gated on
 * `reports.view` (a staff grant).
 *
 * Everything the page draws comes back in `report`; there is no second round
 * trip and no per-widget endpoint. The heavy lifting (raw aggregate SQL over
 * `orders`, currency resolution, gap-filled buckets) is `ReportsService`,
 * behind a 6h cache-first read.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class ReportsResolver {
  constructor(
    private readonly reports: ReportsService,
    private readonly exports: ReportsExportService,
  ) {}

  @Query(() => ReportPayloadModel, {
    description:
      'Revenue, orders, fulfilment and the market / product breakdowns for a window and set of filters. Admin only (reports.view).',
  })
  @Permissions('reports.view')
  report(
    @Args('filter') filter: ReportFilterInput,
  ): Promise<ReportPayloadModel> {
    return this.reports.report(filter);
  }

  @Mutation(() => ExportJobModel, {
    description:
      'Generate a structured PDF of the current report (every figure, every row). xlsx is produced client-side.',
  })
  @Permissions('reports.view')
  reportsStartExport(
    @Args('filter') filter: ReportFilterInput,
    @Args('format', { type: () => ReportExportFormat }) format: ReportExportFormat,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    if (format !== ReportExportFormat.PDF) {
      throw AppException.validation(
        'Only PDF is generated server-side; xlsx is built in the browser.',
      );
    }
    return this.exports.start(me.id, filter);
  }

  @Query(() => ExportJobModel, {
    description: 'Poll a report export job started with reportsStartExport.',
  })
  @Permissions('reports.view')
  reportsExportJob(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.exports.job(id, me.id);
  }
}
