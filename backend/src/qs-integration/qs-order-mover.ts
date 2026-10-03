import { Injectable } from '@nestjs/common';

/**
 * THE ONLY SEAM between QS Integration and the order pipeline.
 *
 * The module is built dormant: it must not touch `OrderMutationsService`, the
 * status machine, stock or the wallet until the owner says "integrate". This
 * port is how that is enforced structurally rather than by promise — every
 * status move QS wants (WFD→DIP on push, DIP→delivered/returned from the poll)
 * goes through `QS_ORDER_MOVER`, and the default binding refuses.
 *
 * TO INTEGRATE (the one deliberate change, done on the owner's word):
 *   1. export `OrderMutationsService` from OrdersModule;
 *   2. import OrdersModule in QsIntegrationModule;
 *   3. bind `QS_ORDER_MOVER` to an adapter whose methods call
 *      `OrderMutationsService.transition(id, to, actorId)` — the SAME path a
 *      human's button uses, so legality, stock gate, fees, activity log,
 *      notifications and cache invalidation all stay single-sourced.
 *
 * `wired` is what `setEnabled(true)` checks: the master switch cannot be armed
 * while the mover is the refusing default, so "enabled" can never mean
 * "pushing parcels but leaving orders in WFD forever".
 */
export const QS_ORDER_MOVER = Symbol('QS_ORDER_MOVER');

import type { DispatchSource } from '../orders/dispatch-gate';

export type MoveTarget = 'dip' | 'delivered' | 'returned';

export interface QsOrderMover {
  readonly wired: boolean;
  /** Throws (AppException) when the move is refused; the caller records why. */
  move(
    orderId: bigint,
    to: MoveTarget,
    actorId: bigint,
    source?: DispatchSource,
  ): Promise<void>;
}

@Injectable()
export class NotWiredOrderMover implements QsOrderMover {
  readonly wired = false;
  move(): Promise<void> {
    return Promise.reject(
      new Error(
        'QS Integration is not wired to the order pipeline yet (QS_ORDER_MOVER).',
      ),
    );
  }
}
