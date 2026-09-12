import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthzService } from '../authz/authz.service';
import type { AuthContextUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { ExportJobModel } from '../admin/admin.models';
import {
  ReportExportFormat,
  ReportFilterInput,
} from '../reports/reports.models';
import { AgentsPerformanceService } from './agents-performance.service';
import { AgentsPerformanceExportService } from './agents-performance-export.service';
import { AgentPerfPayloadModel } from './agents-performance.models';

/**
 * Agent performance — one read query, plus the PDF export job.
 *
 * SAME THREE GRANTS AS REPORTS/INSIGHTS: `reports.view` (staff, free merchant
 * filter) / `reports.viewOwn` (merchant, `merchantId` forced to `me.id`) /
 * `reports.viewOwnAgent` (agent/supervisor, `agentId` forced to `me.id`).
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class AgentsPerformanceResolver {
  constructor(
    private readonly service: AgentsPerformanceService,
    private readonly exports: AgentsPerformanceExportService,
    private readonly authz: AuthzService,
  ) {}

  private async scopeFilter(
    filter: ReportFilterInput,
    me: AuthContextUser,
  ): Promise<ReportFilterInput> {
    const perms = await this.authz.getEffectivePermissions(me.id);
    if (perms.has('reports.view')) return filter;
    if (perms.has('reports.viewOwn')) {
      return { ...filter, merchantId: String(me.id) };
    }
    if (perms.has('reports.viewOwnAgent')) {
      return { ...filter, agentId: String(me.id) };
    }
    throw AppException.forbidden();
  }

  @Query(() => AgentPerfPayloadModel, {
    description:
      'Agent performance for a window and set of filters: the desk summary, the per-agent scorecard, the daily desk board and the agent-by-day detail. Same filter input and same grants as `report` / `insights`.',
  })
  async agentsPerformance(
    @Args('filter') filter: ReportFilterInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AgentPerfPayloadModel> {
    return this.service.agentsPerformance(await this.scopeFilter(filter, me));
  }

  @Mutation(() => ExportJobModel, {
    description:
      'Generate a structured PDF of the current agent performance view. xlsx is produced client-side.',
  })
  async agentsPerformanceStartExport(
    @Args('filter') filter: ReportFilterInput,
    @Args('format', { type: () => ReportExportFormat })
    format: ReportExportFormat,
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
    description:
      'Poll an agent performance export job started with agentsPerformanceStartExport.',
  })
  agentsPerformanceExportJob(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.exports.job(id, me.id);
  }
}
