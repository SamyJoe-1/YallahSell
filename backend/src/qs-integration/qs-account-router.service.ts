import { Injectable } from '@nestjs/common';
import { QsAccountService } from './qs-account.service';
import { QsGateway } from './qs-gateway.service';
import type { QsBulkQuantity } from './qs.types';

/** One account's answer to "is this the account?" */
export type AccountAttempt<T> =
  | { kind: 'hit'; value: T }
  /** Not this account (SKU / AWB not there, or it failed) — try the next one. */
  | { kind: 'miss'; reason: string; down?: boolean };

export type FirstHit<T> =
  | { ok: true; accountId: number; value: T }
  | {
      ok: false;
      misses: Array<{ accountId: number; reason: string; down: boolean }>;
    };

/** What the stock picker decided for one order. */
export type StockPick =
  | { ok: true; accountId: number }
  | { ok: false; kind: 'out_of_stock' | 'unavailable'; message: string };

const chunk = <T>(a: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
};

/**
 * THE ONE PLACE that walks a country's QS accounts.
 *
 * A country can hold several QS accounts, in PRIORITY order. Whenever we need
 * "the account that has this SKU / this AWB", the answer is: ask the accounts
 * one by one, in priority order, and stop at the first that has it. That loop
 * lives here — `firstHit` — and nowhere else; every caller hands it the account
 * list and a per-account attempt, and gets back the winning account.
 *
 *   firstHit       the loop itself, generic over any QS call.
 *   accountsFor    the ordered account list of a country, an already-known
 *                  account (e.g. the one that created an AWB) moved to the front.
 *   stockPicker    "which account can ship this whole order?" — built on
 *                  firstHit, with each account's stock fetched ONCE per batch and
 *                  a running balance per (account, SKU), so two orders in one
 *                  batch never both take the last unit of the same account.
 *
 * RULE FOR AN ORDER: one order = one parcel = one account. The first account (by
 * priority) that carries EVERY SKU of the order with enough stock wins. An order
 * whose SKUs exist only spread across different accounts cannot ship as one
 * parcel and is refused with that reason.
 */
@Injectable()
export class QsAccountRouter {
  constructor(
    private readonly accounts: QsAccountService,
    private readonly gateway: QsGateway,
  ) {}

  /** Ask accounts in order; the first `hit` wins. Every miss is reported. */
  async firstHit<T>(
    accountIds: number[],
    attempt: (accountId: number) => Promise<AccountAttempt<T>>,
  ): Promise<FirstHit<T>> {
    const misses: Array<{ accountId: number; reason: string; down: boolean }> =
      [];
    for (const accountId of accountIds) {
      const r = await attempt(accountId);
      if (r.kind === 'hit') return { ok: true, accountId, value: r.value };
      misses.push({ accountId, reason: r.reason, down: r.down ?? false });
    }
    return { ok: false, misses };
  }

  /** Usable accounts of a country, priority order; `preferred` first if listed. */
  async accountsFor(
    countryCode: string,
    preferred?: number | null,
  ): Promise<number[]> {
    const all =
      (await this.accounts.usableByCountry()).get(countryCode.toUpperCase()) ??
      [];
    if (preferred == null) return all;
    return [preferred, ...all.filter((id) => id !== preferred)];
  }

  /**
   * Where does each SKU live? Bulk form of `firstHit`: accounts are asked in
   * priority order and a SKU is settled by the FIRST account that carries it
   * (stock 0 included — "has the SKU" is existence, not availability). SKUs an
   * account does not know go on to the next one. An account that errors
   * (auth/network) is skipped and remembered as `down`, so a SKU nobody found
   * is `qs_error` only when some account could not answer — never a false
   * "not found".
   */
  async resolveQuantities(
    accountIds: number[],
    skus: string[],
  ): Promise<
    Map<
      string,
      | { found: true; accountId: number; available: number }
      | { found: false; down: boolean; message: string }
    >
  > {
    const out = new Map<
      string,
      | { found: true; accountId: number; available: number }
      | { found: false; down: boolean; message: string }
    >();
    let left = [...new Set(skus)];
    const downMsgs: string[] = [];
    for (const accountId of accountIds) {
      if (left.length === 0) break;
      const next: string[] = [];
      for (const part of chunk(left, 50)) {
        const r = await this.gateway.bulkProductQuantity(accountId, part);
        if (!r.ok) {
          downMsgs.push(`account #${accountId}: ${r.message}`);
          next.push(...part);
          continue;
        }
        for (const q of r.data) {
          if (q.found) {
            out.set(q.sku, { found: true, accountId, available: q.available });
          } else next.push(q.sku);
        }
      }
      left = next;
    }
    for (const sku of left) {
      out.set(
        sku,
        downMsgs.length > 0
          ? { found: false, down: true, message: `QS did not answer — ${downMsgs.join(' | ')}` }
          : { found: false, down: false, message: 'Inventory not found on QS' },
      );
    }
    return out;
  }

  /**
   * Build a picker for one batch. `skus` = every SKU code the batch needs; each
   * account's quantities for them are fetched lazily, once, the first time an
   * order reaches that account.
   */
  stockPicker(skus: string[]): {
    pick: (
      accountIds: number[],
      need: Map<string, number>,
    ) => Promise<StockPick>;
  } {
    const snapshots = new Map<
      number,
      Promise<Map<string, QsBulkQuantity> | { error: string }>
    >();
    const balance = new Map<string, number>(); // `${account}|${sku}` → left

    const snapshot = (
      accountId: number,
    ): Promise<Map<string, QsBulkQuantity> | { error: string }> => {
      let p = snapshots.get(accountId);
      if (!p) {
        p = (async () => {
          const m = new Map<string, QsBulkQuantity>();
          for (const part of chunk(skus, 50)) {
            const r = await this.gateway.bulkProductQuantity(accountId, part);
            if (!r.ok) return { error: r.message };
            for (const q of r.data) {
              m.set(q.sku, q);
              if (q.found) balance.set(`${accountId}|${q.sku}`, q.available);
            }
          }
          return m;
        })();
        snapshots.set(accountId, p);
      }
      return p;
    };

    const pick = async (
      accountIds: number[],
      need: Map<string, number>,
    ): Promise<StockPick> => {
      const r = await this.firstHit<true>(accountIds, async (accountId) => {
        const snap = await snapshot(accountId);
        if ('error' in snap) {
          return { kind: 'miss', reason: snap.error, down: true };
        }
        const short: string[] = [];
        for (const [sku, n] of need) {
          const q = snap.get(sku);
          const left = balance.get(`${accountId}|${sku}`) ?? 0;
          if (!q || !q.found) short.push(`${sku}: not found`);
          else if (left < n) short.push(`${sku}: need ${n}, has ${left}`);
        }
        if (short.length > 0) {
          return { kind: 'miss', reason: short.join('; ') };
        }
        // Claim the units on THIS account's running balance.
        for (const [sku, n] of need) {
          const k = `${accountId}|${sku}`;
          balance.set(k, (balance.get(k) ?? 0) - n);
        }
        return { kind: 'hit', value: true };
      });
      if (r.ok) return { ok: true, accountId: r.accountId };
      if (r.misses.length > 0 && r.misses.every((m) => m.down)) {
        return {
          ok: false,
          kind: 'unavailable',
          message: `QS stock check failed (${r.misses[0].reason}) — not pushing without it.`,
        };
      }
      const detail = r.misses
        .filter((m) => !m.down)
        .map((m) =>
          r.misses.length > 1
            ? `account #${m.accountId}: ${m.reason}`
            : m.reason,
        )
        .join(' | ');
      return {
        ok: false,
        kind: 'out_of_stock',
        message: `QS stock: ${detail}`,
      };
    };

    return { pick };
  }
}
