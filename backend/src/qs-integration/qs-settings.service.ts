import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import { open, seal, secretBoxReady } from '../common/crypto/secret-box';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { QsClient } from './qs-client';
import { QS_ORDER_MOVER } from './qs-order-mover';
import type { QsOrderMover } from './qs-order-mover';
import type { QsCredentials, StatusMapOverride } from './qs.types';

export interface QsSettings {
  enabled: boolean;
  baseUrl: string;
  accountNumber: string | null;
  hasAccessToken: boolean;
  timeoutMs: number;
  cronEnabled: boolean;
  cronIntervalMin: number;
  maxPushAttempts: number;
  countryCodes: string | null;
  systemActorId: bigint | null;
  statusMap: StatusMapOverride | null;
  lastTestAt: Date | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
  lastCronAt: Date | null;
  lastCronSummary: string | null;
}

export interface QsSettingsPatch {
  baseUrl?: string;
  accountNumber?: string;
  /** Write-only. Omitted/empty = keep the stored one. */
  accessToken?: string;
  timeoutMs?: number;
  cronEnabled?: boolean;
  cronIntervalMin?: number;
  maxPushAttempts?: number;
  countryCodes?: string | null;
  systemActorId?: bigint | null;
  statusMap?: StatusMapOverride | null;
}

interface Row {
  enabled: number | bigint | boolean;
  base_url: string;
  account_number: string | null;
  access_token_enc: Buffer | null;
  timeout_ms: number;
  cron_enabled: number | bigint | boolean;
  cron_interval_min: number;
  max_push_attempts: number;
  country_codes: string | null;
  system_actor_id: bigint | null;
  status_map_json: string | StatusMapOverride | null;
  last_test_at: Date | null;
  last_test_ok: number | bigint | boolean | null;
  last_test_message: string | null;
  last_cron_at: Date | null;
  last_cron_summary: string | null;
}

const truthy = (v: number | bigint | boolean | null): boolean =>
  v === true || Number(v) === 1;

/**
 * qs_settings (066) — the single settings row.
 *
 * CACHE POLICY: none, and that is deliberate. It is one primary-key row, read
 * once per push/sync BATCH (never per order), and it carries a credential — a
 * decryptable secret has no business sitting in Redis. The token is sealed at
 * rest with the same AES-256-GCM box as every other third-party credential
 * (`common/crypto/secret-box`), is write-only over GraphQL, and is never logged.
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
      SELECT enabled, base_url, account_number, access_token_enc, timeout_ms,
             cron_enabled, cron_interval_min, max_push_attempts, country_codes, system_actor_id,
             status_map_json, last_test_at, last_test_ok, last_test_message,
             last_cron_at, last_cron_summary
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
      baseUrl: r.base_url,
      accountNumber: r.account_number,
      hasAccessToken: !!r.access_token_enc && r.access_token_enc.length > 0,
      timeoutMs: Number(r.timeout_ms),
      cronEnabled: truthy(r.cron_enabled),
      cronIntervalMin: Number(r.cron_interval_min),
      maxPushAttempts: Number(r.max_push_attempts),
      countryCodes: r.country_codes,
      systemActorId:
        r.system_actor_id === null ? null : BigInt(r.system_actor_id),
      statusMap,
      lastTestAt: r.last_test_at,
      lastTestOk: r.last_test_ok === null ? null : truthy(r.last_test_ok),
      lastTestMessage: r.last_test_message,
      lastCronAt: r.last_cron_at,
      lastCronSummary: r.last_cron_summary,
    };
  }

  /** Decrypted credentials, or a clear refusal. Never returned to a client. */
  async credentials(): Promise<QsCredentials> {
    const r = await this.row();
    if (!r.account_number || !r.access_token_enc) {
      throw AppException.validation(
        'QS credentials are not configured (account number + access token).',
        { rule: 'qs_not_configured' },
      );
    }
    return {
      baseUrl: r.base_url,
      accountNumber: r.account_number,
      accessToken: open(r.access_token_enc),
      timeoutMs: Number(r.timeout_ms),
    };
  }

  async client(): Promise<QsClient> {
    return new QsClient(await this.credentials());
  }

  async update(patch: QsSettingsPatch, actorId: bigint): Promise<QsSettings> {
    if (patch.baseUrl !== undefined) {
      let u: URL;
      try {
        u = new URL(patch.baseUrl);
      } catch {
        throw AppException.validation('Base URL is not a valid URL.');
      }
      // The token is sent to whatever host is here. https only, so a typo or a
      // hostile edit cannot make the credential travel in the clear.
      if (u.protocol !== 'https:') {
        throw AppException.validation('Base URL must use https.');
      }
    }
    if (patch.accessToken && !secretBoxReady()) {
      throw AppException.conflict(
        'SECRETS_KEY is not configured — cannot store the access token safely.',
      );
    }
    const sets: string[] = [];
    const args: unknown[] = [];
    const add = (col: string, v: unknown): void => {
      sets.push(`${col} = ?`);
      args.push(v);
    };
    if (patch.baseUrl !== undefined)
      add('base_url', patch.baseUrl.replace(/\/+$/, ''));
    if (patch.accountNumber !== undefined)
      add('account_number', patch.accountNumber.trim());
    if (patch.accessToken)
      add('access_token_enc', seal(patch.accessToken.trim()));
    if (patch.timeoutMs !== undefined) add('timeout_ms', patch.timeoutMs);
    if (patch.cronEnabled !== undefined)
      add('cron_enabled', patch.cronEnabled ? 1 : 0);
    if (patch.cronIntervalMin !== undefined)
      add('cron_interval_min', patch.cronIntervalMin);
    if (patch.maxPushAttempts !== undefined)
      add('max_push_attempts', patch.maxPushAttempts);
    if (patch.countryCodes !== undefined) {
      const codes = (patch.countryCodes ?? '')
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean);
      if (codes.some((c) => !/^[A-Z]{2}$/.test(c))) {
        throw AppException.validation(
          'Country scope must be ISO-2 codes, e.g. SA or SA,AE.',
        );
      }
      add('country_codes', codes.length ? codes.join(',') : null);
    }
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
      if (!s.accountNumber || !s.hasAccessToken) {
        throw AppException.validation(
          'Save the account number and access token first.',
        );
      }
      if (!s.systemActorId) {
        throw AppException.validation(
          'Set the system user the cron moves orders as before enabling.',
        );
      }
      if (s.lastTestOk !== true) {
        throw AppException.validation(
          'Run a successful connection test before enabling.',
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

  /**
   * Connection test: credentials are checked by asking QS for a SKU's quantity.
   * A wrong token answers code 14 (auth); a right one answers success or a
   * "wrong SKU" business error — both prove the credentials are good, so only
   * `auth`/`network`/`protocol` count as a failed test.
   */
  async testConnection(): Promise<{ ok: boolean; message: string }> {
    let message: string;
    let ok = false;
    try {
      const client = await this.client();
      const r = await client.productQuantity('__qs_connection_test__');
      if (r.ok || r.kind === 'business') {
        ok = true;
        message = 'Connected — credentials accepted by QS.';
      } else if (r.kind === 'auth') {
        message = 'QS rejected the account number / access token.';
      } else {
        message = `Could not reach QS: ${r.message}`;
      }
    } catch (e) {
      message =
        e instanceof AppException ? e.message : 'Connection test failed.';
    }
    await this.db.$executeRaw`
      UPDATE qs_settings
         SET last_test_at = NOW(), last_test_ok = ${ok ? 1 : 0},
             last_test_message = ${message.slice(0, 500)}
       WHERE id = 1`;
    return { ok, message };
  }

  async recordCron(summary: string): Promise<void> {
    await this.db.$executeRaw`
      UPDATE qs_settings SET last_cron_at = NOW(),
             last_cron_summary = ${summary.slice(0, 500)} WHERE id = 1`;
  }
}
