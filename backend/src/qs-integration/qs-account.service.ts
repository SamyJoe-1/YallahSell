import { Injectable } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import { open, seal, secretBoxReady } from '../common/crypto/secret-box';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { QsClient } from './qs-client';
import type { QsCredentials } from './qs.types';

export interface QsAccount {
  id: number;
  countryCode: string;
  label: string | null;
  /** Lower is asked first among the same country's accounts. */
  priority: number;
  enabled: boolean;
  baseUrl: string;
  accountNumber: string;
  hasAccessToken: boolean;
  timeoutMs: number;
  lastTestAt: Date | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
}

export interface QsAccountInput {
  id?: number;
  countryCode: string;
  label?: string | null;
  priority?: number;
  enabled?: boolean;
  baseUrl?: string;
  accountNumber?: string;
  /** Write-only. Omitted/empty on an existing account = keep the stored one. */
  accessToken?: string;
  timeoutMs?: number;
}

interface Row {
  id: number;
  country_code: string;
  label: string | null;
  priority: number;
  enabled: number | bigint | boolean;
  base_url: string;
  account_number: string;
  access_token_enc: Buffer | null;
  timeout_ms: number;
  last_test_at: Date | null;
  last_test_ok: number | bigint | boolean | null;
  last_test_message: string | null;
}

const truthy = (v: number | bigint | boolean | null): boolean =>
  v === true || Number(v) === 1;

const COLS = `id, country_code, label, priority, enabled, base_url, account_number,
  access_token_enc, timeout_ms, last_test_at, last_test_ok, last_test_message`;

/**
 * qs_accounts (068, 070) — QS accounts, several per country, in priority order.
 *
 * CACHE POLICY: none. A handful of rows, read once per push/sync BATCH (never
 * per order), carrying credentials — a decryptable secret has no business in
 * Redis. Tokens are sealed at rest (`common/crypto/secret-box`), write-only over
 * GraphQL, never logged.
 */
@Injectable()
export class QsAccountService {
  constructor(private readonly db: CatalogPrismaService) {}

  private toAccount(r: Row): QsAccount {
    return {
      id: Number(r.id),
      countryCode: r.country_code,
      label: r.label,
      priority: Number(r.priority),
      enabled: truthy(r.enabled),
      baseUrl: r.base_url,
      accountNumber: r.account_number,
      hasAccessToken: !!r.access_token_enc && r.access_token_enc.length > 0,
      timeoutMs: Number(r.timeout_ms),
      lastTestAt: r.last_test_at,
      lastTestOk: r.last_test_ok === null ? null : truthy(r.last_test_ok),
      lastTestMessage: r.last_test_message,
    };
  }

  async list(): Promise<QsAccount[]> {
    const rows = await this.db.$queryRawUnsafe<Row[]>(
      `SELECT ${COLS} FROM qs_accounts ORDER BY country_code, priority, id`,
    );
    return rows.map((r) => this.toAccount(r));
  }

  private async row(id: number): Promise<Row> {
    const rows = await this.db.$queryRawUnsafe<Row[]>(
      `SELECT ${COLS} FROM qs_accounts WHERE id = ?`,
      id,
    );
    if (!rows[0]) throw AppException.notFound('QS account not found');
    return rows[0];
  }

  async get(id: number): Promise<QsAccount> {
    return this.toAccount(await this.row(id));
  }

  /**
   * country code → its usable account ids (enabled, with credentials), in the
   * order they are asked: priority, then id. A country absent from this map has
   * NO QS integration, and its orders are not sent to QS.
   */
  async usableByCountry(): Promise<Map<string, number[]>> {
    const rows = await this.db.$queryRaw<
      { id: number; country_code: string }[]
    >`SELECT id, country_code FROM qs_accounts
       WHERE enabled = 1 AND account_number <> '' AND access_token_enc IS NOT NULL
       ORDER BY country_code, priority, id`;
    const m = new Map<string, number[]>();
    for (const r of rows) {
      const k = r.country_code.toUpperCase();
      m.set(k, [...(m.get(k) ?? []), Number(r.id)]);
    }
    return m;
  }

  async credentials(id: number): Promise<QsCredentials> {
    const r = await this.row(id);
    if (!r.account_number || !r.access_token_enc) {
      throw AppException.validation(
        'QS credentials are not configured for this account.',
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

  async client(id: number): Promise<QsClient> {
    return new QsClient(await this.credentials(id));
  }

  async upsert(i: QsAccountInput, actorId: bigint): Promise<QsAccount> {
    const code = i.countryCode.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) {
      throw AppException.validation('Country must be an ISO-2 code, e.g. SA.');
    }
    const [known] = await this.db.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) AS n FROM countries WHERE code = ${code}`;
    if (Number(known.n) === 0) {
      throw AppException.validation(`Country ${code} does not exist.`);
    }
    if (i.baseUrl !== undefined) {
      let u: URL;
      try {
        u = new URL(i.baseUrl);
      } catch {
        throw AppException.validation('Base URL is not a valid URL.');
      }
      // The token is sent to whatever host is here — https only.
      if (u.protocol !== 'https:') {
        throw AppException.validation('Base URL must use https.');
      }
    }
    if (i.accessToken && !secretBoxReady()) {
      throw AppException.conflict(
        'SECRETS_KEY is not configured — cannot store the access token safely.',
      );
    }
    if (i.priority !== undefined && !Number.isInteger(i.priority)) {
      throw AppException.validation('Priority must be a whole number.');
    }

    if (!i.id) {
      if (!i.accountNumber?.trim() || !i.accessToken?.trim()) {
        throw AppException.validation(
          'Account number and access token are required.',
        );
      }
      await this.db.$executeRaw`
        INSERT INTO qs_accounts
          (country_code, label, priority, enabled, base_url, account_number, access_token_enc, timeout_ms, updated_by)
        VALUES (${code}, ${i.label?.trim() || null}, ${i.priority ?? 100}, ${i.enabled === false ? 0 : 1},
                ${(i.baseUrl ?? 'https://erp.quick-silver.express').replace(/\/+$/, '')},
                ${i.accountNumber.trim()}, ${seal(i.accessToken.trim())},
                ${i.timeoutMs ?? 20000}, ${actorId})`;
      // Not LAST_INSERT_ID(): the pool may answer it from another connection.
      const [created] = await this.db.$queryRaw<{ id: number }[]>`
        SELECT id FROM qs_accounts
         WHERE country_code = ${code} AND account_number = ${i.accountNumber.trim()}
         ORDER BY id DESC LIMIT 1`;
      return this.get(Number(created.id));
    }

    await this.row(i.id); // 404 before writing
    const sets: string[] = ['country_code = ?'];
    const args: unknown[] = [code];
    const add = (col: string, v: unknown): void => {
      sets.push(`${col} = ?`);
      args.push(v);
    };
    if (i.label !== undefined) add('label', i.label?.trim() || null);
    if (i.priority !== undefined) add('priority', i.priority);
    if (i.enabled !== undefined) add('enabled', i.enabled ? 1 : 0);
    if (i.baseUrl !== undefined) add('base_url', i.baseUrl.replace(/\/+$/, ''));
    if (i.accountNumber !== undefined) {
      add('account_number', i.accountNumber.trim());
    }
    if (i.accessToken?.trim())
      add('access_token_enc', seal(i.accessToken.trim()));
    if (i.timeoutMs !== undefined) add('timeout_ms', i.timeoutMs);
    // New credentials invalidate the last test result.
    if (
      i.accountNumber !== undefined ||
      i.accessToken?.trim() ||
      i.baseUrl !== undefined
    ) {
      add('last_test_ok', null);
      add('last_test_at', null);
      add('last_test_message', null);
    }
    add('updated_by', actorId);
    await this.db.$executeRawUnsafe(
      `UPDATE qs_accounts SET ${sets.join(', ')} WHERE id = ?`,
      ...args,
      i.id,
    );
    return this.get(i.id);
  }

  /** Only an account no shipment ever used can be deleted; otherwise disable it. */
  async remove(id: number): Promise<void> {
    await this.row(id);
    const [used] = await this.db.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) AS n FROM qs_shipments WHERE account_id = ${id}`;
    if (Number(used.n) > 0) {
      throw AppException.conflict(
        'This account has shipments — disable it instead of deleting it.',
      );
    }
    await this.db.$executeRaw`DELETE FROM qs_accounts WHERE id = ${id}`;
  }

  /**
   * Credentials are checked by asking QS for a SKU's quantity. A wrong token
   * answers code 14 (auth); a right one answers success or a "wrong SKU"
   * business error — both prove the credentials are good.
   */
  async test(id: number): Promise<{ ok: boolean; message: string }> {
    let message: string;
    let ok = false;
    try {
      const client = await this.client(id);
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
      UPDATE qs_accounts
         SET last_test_at = NOW(), last_test_ok = ${ok ? 1 : 0},
             last_test_message = ${message.slice(0, 500)}
       WHERE id = ${id}`;
    return { ok, message };
  }
}
