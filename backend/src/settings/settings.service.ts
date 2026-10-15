import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { AppSetting } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { runtimeFlags } from '../common/runtime-flags';
import {
  SETTING_DEFAULTS,
  SETTING_KEYS,
  type SettingKey,
} from './settings.keys';

/**
 * Platform settings store. DB is the source of truth; every instance keeps a
 * hot in-memory snapshot (runtimeFlags) so reads cost nothing per request.
 * A background poll (30s) re-syncs so horizontally scaled instances converge
 * shortly after a super-admin flips a flag. (Redis pub/sub replaces the poll
 * once Redis is provisioned — the adapter seam is this service.)
 */
@Injectable()
export class SettingsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SettingsService.name);
  private pollTimer?: NodeJS.Timeout;
  private static readonly POLL_MS = 30_000;

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    await this.ensureDefaults();
    await this.reload();
    this.pollTimer = setInterval(() => {
      void this.reload().catch((e) =>
        this.logger.warn(`Settings re-sync failed: ${(e as Error).message}`),
      );
    }, SettingsService.POLL_MS);
    this.pollTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
  }

  /** Insert any missing whitelisted settings with their defaults (idempotent). */
  private async ensureDefaults(): Promise<void> {
    for (const key of SETTING_KEYS) {
      const def = SETTING_DEFAULTS[key];
      await this.prisma.appSetting.upsert({
        where: { key },
        update: {}, // never clobber an existing value
        create: { key, value: def.value, description: def.description },
      });
    }
  }

  /** Pull all flags from DB into the process-local snapshot. */
  async reload(): Promise<void> {
    const rows = await this.prisma.appSetting.findMany({
      where: { key: { in: SETTING_KEYS as unknown as string[] } },
      select: { key: true, value: true },
    });
    for (const row of rows) {
      const on = row.value === true;
      if (row.key === 'debug_mode') runtimeFlags.debugMode = on;
      if (row.key === 'diagnostics_mode') runtimeFlags.diagnosticsMode = on;
      if (row.key === 'perf_log_mode') runtimeFlags.perfLogMode = on;
    }
  }

  /**
   * NOT CACHED, and this is the stated reason doctrine §5.1 requires.
   *
   * This is the admin Settings screen's own read — a handful of rows, opened
   * by one operator when they are about to CHANGE a flag. It is the one screen
   * where showing a value from cache is actively wrong: the operator toggles
   * `debug_mode`, the page re-reads, and a cached row would show the old state
   * and invite a second toggle that flips it back.
   *
   * The hot path does not come through here at all. Runtime flag checks read
   * `runtimeFlags`, an in-process snapshot refreshed by `reload()` every 30s —
   * zero queries and zero Redis round trips per request, which is strictly
   * better than a cache. This method exists only to render the settings table.
   */
  async list(): Promise<AppSetting[]> {
    // Only the boolean flags the Settings switches render. Other keys in this
    // table (the in-house merchant list) have their own typed field.
    return this.prisma.appSetting.findMany({
      where: { key: { in: SETTING_KEYS as unknown as string[] } },
      orderBy: { key: 'asc' },
    });
  }

  async update(
    key: SettingKey,
    value: boolean,
    updatedById: bigint,
  ): Promise<AppSetting> {
    const row = await this.prisma.appSetting.upsert({
      where: { key },
      update: { value, updatedById },
      create: {
        key,
        value,
        updatedById,
        description: SETTING_DEFAULTS[key].description,
      },
    });
    await this.reload(); // this instance applies the change immediately
    this.logger.log(`Setting "${key}" set to ${value} by user ${updatedById}`);
    return row;
  }
}
