import { UseGuards } from '@nestjs/common';
import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { runtimeFlags } from '../common/runtime-flags';
import { PerfLogFilterInput, RecordPageViewInput } from './dto/perf.inputs';
import { PerfLogEntryModel, PerfLogPage } from './perf.models';
import { perfLog, type PerfEntry } from './perf-log';

function toModel(entry: PerfEntry): PerfLogEntryModel {
  // Both entry shapes are subsets of the flattened model.
  return entry;
}

@Resolver()
export class PerfResolver {
  /**
   * Client page-load telemetry ingest. Public (the login page reports before
   * any session exists); input fully validated/bounded; silently dropped when
   * perf_log_mode is OFF so it cannot be used to write disk at will.
   */
  @Mutation(() => Boolean)
  recordPageView(@Args('input') input: RecordPageViewInput): boolean {
    if (!runtimeFlags.perfLogMode) return false;
    perfLog.write({
      t: new Date().toISOString(),
      type: 'pageview',
      navId: input.navId,
      page: input.page,
      navType: input.navType,
      durationMs: Math.round(input.durationMs * 10) / 10,
      ttfbMs: input.ttfbMs,
      fcpMs: input.fcpMs,
      lcpMs: input.lcpMs,
      domReadyMs: input.domReadyMs,
    });
    return true;
  }

  /**
   * Wipe all perf logs (admin: clear before a fresh test run). Same gate as
   * viewing them; returns the number of day folders removed.
   */
  @Mutation(() => Int)
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('logs.view')
  async clearPerfLogs(): Promise<number> {
    return perfLog.purgeAll();
  }

  /** Days that have perf logs on disk, newest first. */
  @Query(() => [String])
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('logs.view')
  async perfLogDays(): Promise<string[]> {
    return perfLog.listDays();
  }

  /** Hours ("00".."23") with logs for a day, newest first. */
  @Query(() => [String])
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('logs.view')
  async perfLogHours(@Args('day') day: string): Promise<string[]> {
    return perfLog.listHours(day);
  }

  /** Filtered, paginated perf log entries (admin cold path). */
  @Query(() => PerfLogPage)
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('logs.view')
  async perfLogEntries(
    @Args('input') input: PerfLogFilterInput,
  ): Promise<PerfLogPage> {
    const { entries, total } = await perfLog.readEntries({
      day: input.day,
      hour: input.hour !== undefined ? String(input.hour) : undefined,
      type: input.type,
      route: input.route,
      navId: input.navId,
      minMs: input.minMs,
      offset: input.offset ?? 0,
      limit: input.limit ?? 100,
    });
    return { entries: entries.map(toModel), total };
  }
}
