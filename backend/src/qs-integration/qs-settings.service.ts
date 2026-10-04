import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { QS_ORDER_MOVER } from './qs-order-mover';
import type { QsOrderMover } from './qs-order-mover';
import type { StatusMapOverride } from './qs.types';

/**
 * The GLOBAL half of QS Integration: master switch, cron, status words, system
 * user. Credentials are per country and live in `qs_accounts` (068) — see
 * QsAccountService.
 */
export interface QsSettings {
  enabled: boolean;
  cronEnabled: boolean;
  cronIntervalMin: number;
  maxPushAttempts: number;
  systemActorId: bigint | null;
  statusMap: StatusMapOverride | null;
  lastCronAt: Date | null;
  lastCronSummary: string | null;
}

export interface QsSettingsPatch {
  cronEnabled?: boolean;
  cronIntervalMin?: number;
  maxPushAttempts?: number;
  systemActorId?: bigint | null;
  statusMap?: StatusMapOverride | null;
}

interface Row {
  enabled: number | bigint | boolean;
  cron_enabled: number | bigint | boolean;
  cron_interval_min: number;
  max_push_attempts: number;
  system_actor_id: bigint | null;
  status_map_json: string | StatusMapOverride | null;
  last_cron_at: Date | null;
  last_cron_summary: string | null;
}

const truthy = (v: number | bigint | boolean | null): boolean =>
  v === true || Number(v) === 1;

/**
 * qs_settings (066) — the single settings row.
 *
 * CACHE POLICY: none, and that is deliberate. It is one primary-key row, read
 * once per push/sync BATCH (never per order). No secret lives here any more.
 */
@Injectable()
export class QsSettingsService {
  private readonly logger = new Logger(QsSettingsService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    @Inject(QS_ORDER_MOVER) private readonly mover: QsOrderMover,
  ) {}

  private async row(): Promise<Row> {
    const rows = await this.db.$queryRaw<Row[]>`
      SELECT enabled, cron_enabled, cron_interval_min, max_push_attempts,
             system_actor_id, status_map_json, last_cron_at, last_cron_summary
        FROM qs_settings WHERE id = 1`;
    if (!rows[0]) {
      // 066 seeds the row; missing means the migration did not run.
      throw AppException.conflict(
        'QS Integration is not installed — run the 066 catalog migration.',
      );
    }
    return rows[0];
  }

  async get(): Promise<QsSettings> {
    const r = await this.row();
    let statusMap: StatusMapOverride | null = null;
    if (r.status_map_json) {
      try {
        statusMap =
          typeof r.status_map_json === 'string'
            ? (JSON.parse(r.status_map_json) as StatusMapOverride)
            : r.status_map_json;
      } catch {
        statusMap = null;
      }
    }
    return {
      enabled: truthy(r.enabled),
      cronEnabled: truthy(r.cron_enabled),
      cronIntervalMin: Number(r.cron_interval_min),
      maxPushAttempts: Number(r.max_push_attempts),
      systemActorId:
        r.system_actor_id === null ? null : BigInt(r.system_actor_id),
      statusMap,
      lastCronAt: r.last_cron_at,
      lastCronSummary: r.last_cron_summary,
    };
  }

  async update(patch: QsSettingsPatch, actorId: bigint): Promise<QsSettings> {
    const sets: string[] = [];
    const args: unknown[] = [];
    const add = (col: string, v: unknown): void => {
      sets.push(`${col} = ?`);
      args.push(v);
    };
    if (patch.cronEnabled !== undefined)
      add('cron_enabled', patch.cronEnabled ? 1 : 0);
    if (patch.cronIntervalMin !== undefined)
      add('cron_interval_min', patch.cronIntervalMin);
    if (patch.maxPushAttempts !== undefined)
      add('max_push_attempts', patch.maxPushAttempts);
    if (patch.systemActorId !== undefined)
      add('system_actor_id', patch.systemActorId);
    if (patch.statusMap !== undefined) {
      add(
        'status_map_json',
        patch.statusMap ? JSON.stringify(patch.statusMap) : null,
      );
    }
    if (sets.length > 0) {
      add('updated_by', actorId);
      await this.db.$executeRawUnsafe(
        `UPDATE qs_settings SET ${sets.join(', ')} WHERE id = 1`,
        ...args,
      );
    }
    return this.get();
  }

  /**
   * The master switch. Kept out of `update()` so flipping it is always an
   * explicit, single-purpose act — never a side effect of saving a form.
   * Refuses to arm a module that has nothing to arm it with.
   */
  async setEnabled(on: boolean, actorId: bigint): Promise<QsSettings> {
    if (on) {
      if (!this.mover.wired) {
        throw AppException.conflict(
          'QS Integration is not integrated with orders yet — it cannot be enabled until the order mover is wired.',
          { rule: 'qs_not_wired' },
        );
      }
      const s = await this.get();
      if (!s.systemActorId) {
        throw AppException.validation(
          'Set the system user the cron moves orders as before enabling.',
        );
      }
      const [ok] = await this.db.$queryRaw<{ n: bigint }[]>`
        SELECT COUNT(*) AS n FROM qs_accounts WHERE enabled = 1 AND last_test_ok = 1`;
      if (Number(ok.n) === 0) {
        throw AppException.validation(
          'Add at least one country account and pass its connection test before enabling.',
          { rule: 'qs_untested' },
        );
      }
    }
    await this.db.$executeRaw`
      UPDATE qs_settings SET enabled = ${on ? 1 : 0}, updated_by = ${actorId} WHERE id = 1`;
    this.logger.warn(
      `QS Integration ${on ? 'ENABLED' : 'DISABLED'} by user ${actorId}`,
    );
    return this.get();
  }

  async recordCron(summary: string): Promise<void> {
    await this.db.$executeRaw`
      UPDATE qs_settings SET last_cron_at = NOW(),
             last_cron_summary = ${summary.slice(0, 500)} WHERE id = 1`;
  }
}
