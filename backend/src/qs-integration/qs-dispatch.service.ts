import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import {
  DispatchGateRegistry,
  type DispatchGate,
  type DispatchSource,
} from '../orders/dispatch-gate';
import { QsAttemptService } from './qs-attempt.service';
import { QS_ORDER_MOVER } from './qs-order-mover';
import type { QsOrderMover } from './qs-order-mover';
import { QsSettingsService } from './qs-settings.service';
import { QsShipmentService } from './qs-shipment.service';

/** Keep the carrier's own wording; add the prefix only when it has none. */
const prefixed = (m: string): string => (m.startsWith('QS') ? m : 'QS: ' + m);

/** How long the master-switch read is reused inside one process. */
const ACTIVE_MEMO_MS = 3000;

/**
 * QS as the gate on WFD → DIP.
 *
 * While the master switch is on, an order may leave WFD only after QS has a
 * parcel for it (a fresh AWB, or the AWB of the one that already existed — QS's
 * "reference already created" is not an error). Anything else QS or our own
 * shelf says is surfaced to the person and the move is refused; nothing local
 * changes. The status move itself — status, stock deduction, fees — is one
 * database transaction inside `OrderMutationsService.transition`.
 *
 * Cache policy: the switch is a primary-key row read, memoised ≤3 s in-process
 * (a bulk of 200 would otherwise read it 200×). Disabling takes effect within
 * that window; it is a safety switch, not a per-request decision.
 */
@Injectable()
export class QsDispatchService implements DispatchGate, OnModuleInit {
  private memo: { at: number; on: boolean } | null = null;

  constructor(
    private readonly registry: DispatchGateRegistry,
    private readonly settings: QsSettingsService,
    private readonly shipments: QsShipmentService,
    private readonly attempts: QsAttemptService,
    @Inject(QS_ORDER_MOVER) private readonly mover: QsOrderMover,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async isActive(): Promise<boolean> {
    const now = Date.now();
    if (this.memo && now - this.memo.at < ACTIVE_MEMO_MS) return this.memo.on;
    const on = this.mover.wired && (await this.settings.get()).enabled;
    this.memo = { at: now, on };
    return on;
  }

  async prepare(
    orderIds: bigint[],
    actorId: bigint,
    source: DispatchSource,
  ): Promise<Map<string, string>> {
    const refused = new Map<string, string>();
    if (orderIds.length === 0) return refused;
    if (source !== 'auto') await this.shipments.forgiveAttempts(orderIds);
    const results = await this.shipments.pushOrders(orderIds, {
      actorId,
      moveOrders: false,
      source,
    });
    for (const r of results) {
      if (r.outcome === 'pushed' || r.outcome === 'already') continue;
      if (r.outcome === 'skipped') continue; // not WFD / outside QS scope
      const message = prefixed(r.message);
      refused.set(r.orderId.toString(), message);
      await this.attempts.record(r.orderId, actorId, source, false, message);
    }
    return refused;
  }

  async before(
    orderId: bigint,
    actorId: bigint,
    source: DispatchSource,
  ): Promise<{ involved: boolean }> {
    if (source !== 'auto') await this.shipments.forgiveAttempts([orderId]);
    const [r] = await this.shipments.pushOrders([orderId], {
      actorId,
      moveOrders: false,
      source,
    });
    if (!r || r.outcome === 'skipped') return { involved: false };
    if (r.outcome === 'pushed' || r.outcome === 'already') {
      return { involved: true };
    }
    throw AppException.conflict(prefixed(r.message), {
      rule: 'qs_refused',
      outcome: r.outcome,
    });
  }

  async record(
    orderId: bigint,
    actorId: bigint,
    source: DispatchSource,
    ok: boolean,
    message: string | null,
  ): Promise<void> {
    await this.attempts.record(orderId, actorId, source, ok, message);
  }
}
